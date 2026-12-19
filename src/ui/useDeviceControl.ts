import { useCallback, useEffect, useRef, useState } from "react";
import { AvTransport, type PlaybackInfo } from "../upnp/avtransport.js";
import type { UpnpDevice } from "../upnp/description.js";

export interface DeviceControl {
	/** Undefined until the device has answered. */
	info?: PlaybackInfo;
	volume?: number;
	error?: string;
	play: () => void;
	pause: () => void;
	stop: () => void;
	/** Jumps forwards, or backwards if negative. */
	seekBy: (seconds: number) => void;
	changeVolume: (change: number) => void;
}

const POLL_MS = 1000;

const describe = (error: unknown) =>
	error instanceof Error ? error.message : String(error);

/** Follows and controls a device, no matter who started the playback. */
export function useDeviceControl(device: UpnpDevice): DeviceControl {
	const [info, setInfo] = useState<PlaybackInfo>();
	const [volume, setVolume] = useState<number>();
	const [commandError, setCommandError] = useState<string>();
	const [pollError, setPollError] = useState<string>();
	// Commands and polls run one after the other, so answers are never outdated.
	const queue = useRef<Promise<void>>(Promise.resolve());
	/** Set until sent to the device; repeated key presses are sent as one. */
	const wantedVolume = useRef<number>(undefined);
	const wantedPosition = useRef<number>(undefined);

	const refresh = useCallback(async () => {
		const transport = new AvTransport(device);
		const [nextInfo, nextVolume] = await Promise.all([
			transport.info(),
			transport.volume(),
		]);
		setInfo({
			...nextInfo,
			position: wantedPosition.current ?? nextInfo.position,
		});
		setVolume(wantedVolume.current ?? nextVolume);
		setPollError(undefined);
	}, [device]);

	useEffect(() => {
		let active = true;
		let timer: NodeJS.Timeout | undefined;
		const poll = () => {
			queue.current = queue.current
				.then(() => (active ? refresh() : undefined))
				.catch((error) => setPollError(describe(error)))
				.then(() => {
					if (active) timer = setTimeout(poll, POLL_MS);
				});
		};
		poll();
		return () => {
			active = false;
			clearTimeout(timer);
		};
	}, [refresh]);

	const send = (command: (transport: AvTransport) => Promise<void>) => {
		setCommandError(undefined);
		queue.current = queue.current
			.then(() => command(new AvTransport(device)))
			.catch((error) => setCommandError(describe(error)))
			.then(refresh)
			.catch((error) => setPollError(describe(error)));
	};

	return {
		info,
		volume,
		error: commandError ?? pollError,
		play: () => send((transport) => transport.play()),
		pause: () => send((transport) => transport.pause()),
		stop: () => send((transport) => transport.stop()),
		seekBy: (seconds) => {
			const from = wantedPosition.current ?? info?.position;
			// Streams have no duration and can't be rewound.
			if (!info?.duration || from === undefined) return;
			const end = Math.max(0, info.duration - 1);
			const target = Math.max(0, Math.min(end, from + seconds));
			wantedPosition.current = target;
			setInfo({ ...info, position: target });
			send(async (transport) => {
				const wanted = wantedPosition.current;
				if (wanted === undefined) return;
				wantedPosition.current = undefined;
				await transport.seek(wanted);
			});
		},
		changeVolume: (change) => {
			const from = wantedVolume.current ?? volume;
			if (from === undefined) return;
			const target = Math.max(0, Math.min(100, from + change));
			wantedVolume.current = target;
			setVolume(target);
			send(async (transport) => {
				const wanted = wantedVolume.current;
				if (wanted === undefined) return;
				wantedVolume.current = undefined;
				await transport.setVolume(wanted);
			});
		},
	};
}
