import { audioType } from "../library/audio.js";
import type { Track } from "../library/scan.js";
import { AvTransport } from "../upnp/avtransport.js";
import type { UpnpDevice } from "../upnp/description.js";
import { serveTrack, type TrackServer } from "./server.js";

export interface NowPlaying {
	track: Track;
	device: UpnpDevice;
	status: "starting" | "playing" | "paused";
	/** In seconds. */
	position?: number;
	duration?: number;
	/** 0 to 100 on most devices; undefined if it can't be controlled. */
	volume?: number;
}

export interface PlayerState {
	current?: NowPlaying;
	error?: string;
}

interface Session {
	now: NowPlaying;
	transport?: AvTransport;
	server?: TrackServer;
	/** The device has our track, so it must be stopped at the end. */
	loaded: boolean;
	startedAt: number;
	failedPolls: number;
	/** Set until sent to the device; repeated key presses are sent as one. */
	wantedPosition?: number;
	wantedVolume?: number;
}

const POLL_MS = 1000;
const START_TIMEOUT_MS = 15_000;
const MAX_FAILED_POLLS = 3;

/** Plays one local track at a time on a UPnP device. */
export class Player {
	readonly #onChange: (state: PlayerState) => void;
	#session: Session | undefined;
	#timer: NodeJS.Timeout | undefined;
	/** Commands run one after the other, so that they can't overtake each other. */
	#queue: Promise<void> = Promise.resolve();

	constructor(onChange: (state: PlayerState) => void) {
		this.#onChange = onChange;
	}

	play(track: Track, device: UpnpDevice): void {
		const previous = this.#session;
		const session: Session = {
			now: { track, device, status: "starting" },
			loaded: false,
			startedAt: Date.now(),
			failedPolls: 0,
		};
		this.#session = session;
		this.#onChange({ current: session.now });
		this.#enqueue(async () => {
			if (previous) await this.#release(previous);
			if (this.#session === session) await this.#start(session);
		}, session);
	}

	togglePause(): void {
		const session = this.#session;
		if (!session) return;
		this.#adjust(session, async (transport) => {
			if (session.now.status === "playing") {
				await transport.pause();
				this.#update(session, { status: "paused" });
			} else if (session.now.status === "paused") {
				await transport.play();
				this.#update(session, { status: "playing" });
			}
		});
	}

	/** Jumps forwards, or backwards if negative. */
	seekBy(seconds: number): void {
		const session = this.#session;
		if (session?.now.position === undefined) return;
		const { position, duration } = session.now;
		const end = duration ? Math.max(0, duration - 1) : Infinity;
		const target = Math.max(0, Math.min(end, position + seconds));
		session.wantedPosition = target;
		this.#update(session, { position: target });
		this.#adjust(session, async (transport) => {
			const wanted = session.wantedPosition;
			if (wanted === undefined) return;
			session.wantedPosition = undefined;
			await transport.seek(wanted);
		});
	}

	changeVolume(change: number): void {
		const session = this.#session;
		if (session?.now.volume === undefined) return;
		const target = Math.max(0, Math.min(100, session.now.volume + change));
		session.wantedVolume = target;
		this.#update(session, { volume: target });
		this.#adjust(session, async (transport) => {
			const wanted = session.wantedVolume;
			if (wanted === undefined) return;
			session.wantedVolume = undefined;
			await transport.setVolume(wanted);
		});
	}

	/** Runs a command whose failure doesn't end the playback. */
	#adjust(
		session: Session,
		command: (transport: AvTransport) => Promise<void>,
	): void {
		this.#enqueue(async () => {
			if (this.#session !== session || !session.transport) return;
			try {
				await command(session.transport);
			} catch (error) {
				// Not every device can do everything; the music goes on.
				if (this.#session === session) {
					this.#onChange({ current: session.now, error: describe(error) });
				}
			}
		}, session);
	}

	stop(): void {
		const session = this.#session;
		if (!session) return;
		this.#finish(session);
		this.#enqueue(() => this.#release(session), session);
	}

	async #start(session: Session): Promise<void> {
		const { track, device } = session.now;
		const mimeType = audioType(track.path) ?? "application/octet-stream";
		const transport = new AvTransport(device);
		session.transport = transport;
		session.server = await serveTrack(track.path, mimeType, transport.host);
		session.loaded = true;
		await transport.load(session.server.url, track.title, mimeType);
		if (this.#session !== session) return;
		await transport.play();
		session.startedAt = Date.now();
		this.#schedulePoll(session);
	}

	#schedulePoll(session: Session): void {
		if (this.#session !== session) return;
		this.#timer = setTimeout(
			() => this.#enqueue(() => this.#poll(session), session),
			POLL_MS,
		);
	}

	async #poll(session: Session): Promise<void> {
		const { transport, server, now } = session;
		if (this.#session !== session || !transport || !server) return;

		try {
			const [info, volume] = await Promise.all([
				transport.info(),
				transport.volume(),
			]);
			const { state, uri } = info;
			if (this.#session !== session) return;
			session.failedPolls = 0;
			const started = now.status !== "starting";
			// Don't jump back to the old value while a change is on its way.
			const progress = {
				position: session.wantedPosition ?? info.position,
				duration: info.duration,
				volume: session.wantedVolume ?? volume,
			};

			if (started && uri && uri !== server.url) {
				// Somebody else took over the device: leave it alone.
				session.loaded = false;
				this.#finish(session);
				await this.#release(session);
				return;
			}
			if (state === "PLAYING") {
				this.#update(session, { status: "playing", ...progress });
			} else if (state === "PAUSED_PLAYBACK") {
				this.#update(session, { status: "paused", ...progress });
			} else if (state === "STOPPED" || state === "NO_MEDIA_PRESENT") {
				if (started) {
					session.loaded = false;
					this.#finish(session);
					await this.#release(session);
					return;
				}
			}
		} catch (error) {
			if (++session.failedPolls >= MAX_FAILED_POLLS) throw error;
		}

		if (
			session.now.status === "starting" &&
			Date.now() - session.startedAt > START_TIMEOUT_MS
		) {
			throw new Error(
				"it did not start playing (unsupported format, or a firewall blocks it from reaching this computer)",
			);
		}
		this.#schedulePoll(session);
	}

	#update(session: Session, change: Partial<NowPlaying>): void {
		if (this.#session !== session) return;
		session.now = { ...session.now, ...change };
		this.#onChange({ current: session.now });
	}

	#finish(session: Session, error?: string): void {
		if (this.#session !== session) return;
		clearTimeout(this.#timer);
		this.#session = undefined;
		this.#onChange({ error });
	}

	/** Stops the device and the file server; may be called more than once. */
	async #release(session: Session): Promise<void> {
		if (session.loaded) {
			session.loaded = false;
			await session.transport?.stop().catch(() => {});
		}
		session.server?.close();
		session.server = undefined;
	}

	#enqueue(command: () => Promise<void>, session: Session): void {
		this.#queue = this.#queue.then(command).catch(async (error) => {
			this.#finish(session, `${session.now.device.name}: ${describe(error)}`);
			await this.#release(session);
		});
	}
}

function describe(error: unknown): string {
	if (!(error instanceof Error)) return String(error);
	// fetch() hides the interesting part in the cause.
	return error.cause instanceof Error ? error.cause.message : error.message;
}
