import { XMLParser } from "fast-xml-parser";
import type { UpnpDevice, UpnpService } from "./description.js";

const TIMEOUT_MS = 5000;
/** UPnP error "transition not available": the device is still busy loading. */
const BUSY = "701";
const BUSY_RETRIES = 5;
const BUSY_DELAY_MS = 400;

const parser = new XMLParser({ removeNSPrefix: true, parseTagValue: false });

type XmlNode = Record<string, unknown>;

class UpnpError extends Error {
	constructor(
		message: string,
		readonly code?: string,
	) {
		super(message);
	}
}

const ENTITIES: Record<string, string> = {
	"&": "&amp;",
	"<": "&lt;",
	">": "&gt;",
	'"': "&quot;",
	"'": "&apos;",
};

const escapeXml = (value: string) =>
	value.replace(/[&<>"']/g, (character) => ENTITIES[character] ?? character);

/** Finds a tag at any depth. */
function findTag(node: unknown, tag: string): unknown {
	if (typeof node !== "object" || node === null) return undefined;
	if (tag in node) return (node as XmlNode)[tag];
	for (const value of Object.values(node)) {
		const found = findTag(value, tag);
		if (found !== undefined) return found;
	}
	return undefined;
}

function findText(node: unknown, tag: string): string {
	const value = findTag(node, tag);
	return typeof value === "string"
		? value.replace(/\p{Cc}+/gu, " ").trim()
		: "";
}

/** The title from the track metadata, which is XML inside of XML. */
function findTitle(position: unknown): string {
	try {
		return findText(parser.parse(findText(position, "TrackMetaData")), "title");
	} catch {
		return "";
	}
}

/** "0:03:25.500" -> 205.5; undefined for "NOT_IMPLEMENTED" and the like. */
function parseTime(value: string): number | undefined {
	const match = /^(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(value);
	if (!match) return undefined;
	return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

/** 205.5 -> "0:03:25" */
function toTime(seconds: number): string {
	const two = (value: number) => String(Math.floor(value)).padStart(2, "0");
	return `${Math.floor(seconds / 3600)}:${two((seconds % 3600) / 60)}:${two(seconds % 60)}`;
}

export interface PlaybackInfo {
	/** PLAYING, PAUSED_PLAYBACK, STOPPED, TRANSITIONING, NO_MEDIA_PRESENT, ... */
	state: string;
	/** What the device is playing; empty if it doesn't tell. */
	uri: string;
	/** Title of what is playing; empty if the device doesn't tell. */
	title: string;
	/** In seconds. */
	position?: number;
	duration?: number;
}

export const hasPlaybackControl = (device: UpnpDevice) =>
	device.services.some((s) => s.type.includes(":service:AVTransport:"));

/** Remote control for the playback of one device. */
export class AvTransport {
	readonly #service: UpnpService;
	/** Volume control; not every device has it. */
	readonly #rendering: UpnpService | undefined;
	readonly #isSonos: boolean;

	constructor(device: UpnpDevice) {
		const service = device.services.find((s) =>
			s.type.includes(":service:AVTransport:"),
		);
		if (!service) throw new Error("The device has no playback control");
		this.#service = service;
		this.#isSonos = /sonos/i.test(device.manufacturer);
		this.#rendering = device.services.find((s) =>
			s.type.includes(":service:RenderingControl:"),
		);
	}

	get host(): string {
		return new URL(this.#service.controlUrl).hostname;
	}

	/** `live` is for endless streams such as radio. */
	async load(
		uri: string,
		title: string,
		mimeType: string,
		live: boolean,
	): Promise<void> {
		const itemClass = live ? "audioBroadcast" : "musicTrack";
		const metadata =
			'<DIDL-Lite xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/">' +
			'<item id="0" parentID="-1" restricted="1">' +
			`<dc:title>${escapeXml(title)}</dc:title>` +
			`<upnp:class>object.item.audioItem.${itemClass}</upnp:class>` +
			`<res protocolInfo="http-get:*:${mimeType}:*">${escapeXml(uri)}</res>` +
			"</item></DIDL-Lite>";
		await this.#call(this.#service, "SetAVTransportURI", {
			// Sonos takes http: for a file with an end, and has its own scheme for radio.
			CurrentURI:
				live && this.#isSonos
					? uri.replace(/^http:/, "x-rincon-mp3radio:")
					: uri,
			CurrentURIMetaData: metadata,
		});
	}

	async play(): Promise<void> {
		for (let attempt = 1; ; attempt++) {
			try {
				await this.#call(this.#service, "Play", { Speed: "1" });
				return;
			} catch (error) {
				const busy = error instanceof UpnpError && error.code === BUSY;
				if (!busy || attempt > BUSY_RETRIES) throw error;
				await new Promise((resolve) => setTimeout(resolve, BUSY_DELAY_MS));
			}
		}
	}

	async pause(): Promise<void> {
		await this.#call(this.#service, "Pause");
	}

	async stop(): Promise<void> {
		await this.#call(this.#service, "Stop");
	}

	async info(): Promise<PlaybackInfo> {
		const [transport, position] = await Promise.all([
			this.#call(this.#service, "GetTransportInfo"),
			this.#call(this.#service, "GetPositionInfo"),
		]);
		return {
			state: findText(transport, "CurrentTransportState"),
			uri: findText(position, "TrackURI"),
			title: findTitle(position),
			position: parseTime(findText(position, "RelTime")),
			duration: parseTime(findText(position, "TrackDuration")),
		};
	}

	/** Jumps to a position in seconds. */
	async seek(position: number): Promise<void> {
		await this.#call(this.#service, "Seek", {
			Unit: "REL_TIME",
			Target: toTime(position),
		});
	}

	/** Undefined if the device doesn't tell. */
	async volume(): Promise<number | undefined> {
		if (!this.#rendering) return undefined;
		try {
			const response = await this.#call(this.#rendering, "GetVolume", {
				Channel: "Master",
			});
			const volume = findText(response, "CurrentVolume");
			return /^\d+$/.test(volume) ? Number(volume) : undefined;
		} catch {
			return undefined;
		}
	}

	async setVolume(volume: number): Promise<void> {
		if (!this.#rendering) throw new Error("The device has no volume control");
		await this.#call(this.#rendering, "SetVolume", {
			Channel: "Master",
			DesiredVolume: String(volume),
		});
	}

	async #call(
		service: UpnpService,
		action: string,
		args: Record<string, string> = {},
	): Promise<unknown> {
		const { type, controlUrl } = service;
		const body = Object.entries({ InstanceID: "0", ...args })
			.map(([name, value]) => `<${name}>${escapeXml(value)}</${name}>`)
			.join("");
		const response = await fetch(controlUrl, {
			method: "POST",
			headers: {
				"Content-Type": 'text/xml; charset="utf-8"',
				SOAPAction: `"${type}#${action}"`,
			},
			body:
				'<?xml version="1.0" encoding="utf-8"?>' +
				'<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">' +
				`<s:Body><u:${action} xmlns:u="${escapeXml(type)}">${body}</u:${action}></s:Body>` +
				"</s:Envelope>",
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		const text = await response.text();
		if (response.ok) return parser.parse(text);

		let fault: unknown;
		try {
			fault = parser.parse(text);
		} catch {
			// Not XML; the status has to do.
		}
		const code = findText(fault, "errorCode");
		const reason = findText(fault, "errorDescription") || code;
		throw new UpnpError(
			`${action} failed: ${reason || `HTTP ${response.status}`}`,
			code,
		);
	}
}
