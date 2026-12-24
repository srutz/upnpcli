import { audioType } from "../library/audio.js";
import type { Track } from "../library/scan.js";
import type { Station } from "../radio/stations.js";
import {
	type MediaServer,
	StreamTap,
	serveStream,
	serveTrack,
} from "./server.js";

/** Where to get the audio from to analyze it. */
export type AudioSource =
	{ type: "file"; path: string } | { type: "stream"; tap: StreamTap };

/** Something that can be played on a device. */
export interface Media {
	title: string;
	mimeType: string;
	/** Has no end, and can't be rewound or continued where it was paused. */
	live: boolean;
	audio: AudioSource;
	/** Makes it available to the device at `host`, at a loudness level. */
	serve: (host: string, loudness: number) => Promise<MediaServer>;
}

export function trackMedia(track: Track): Media {
	const mimeType = audioType(track.path) ?? "application/octet-stream";
	return {
		title: track.title,
		mimeType,
		live: false,
		audio: { type: "file", path: track.path },
		serve: (host, loudness) => serveTrack(track.path, mimeType, host, loudness),
	};
}

export function stationMedia({ name, url, mimeType }: Station): Media {
	const tap = new StreamTap();
	return {
		title: name,
		mimeType,
		live: true,
		audio: { type: "stream", tap },
		serve: (host, loudness) => serveStream(url, mimeType, host, tap, loudness),
	};
}
