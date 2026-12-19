import { audioType } from "../library/audio.js";
import type { Track } from "../library/scan.js";
import type { Station } from "../radio/stations.js";
import { type MediaServer, serveStream, serveTrack } from "./server.js";

/** Something that can be played on a device. */
export interface Media {
	title: string;
	mimeType: string;
	/** Has no end, and can't be rewound or continued where it was paused. */
	live: boolean;
	/** Makes it available to the device at `host`. */
	serve: (host: string) => Promise<MediaServer>;
}

export function trackMedia(track: Track): Media {
	const mimeType = audioType(track.path) ?? "application/octet-stream";
	return {
		title: track.title,
		mimeType,
		live: false,
		serve: (host) => serveTrack(track.path, mimeType, host),
	};
}

export function stationMedia({ name, url, mimeType }: Station): Media {
	return {
		title: name,
		mimeType,
		live: true,
		serve: (host) => serveStream(url, mimeType, host),
	};
}
