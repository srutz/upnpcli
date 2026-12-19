import { printable } from "../library/scan.js";
import { openStream } from "../player/server.js";
import { type Station, stationSchema } from "./stations.js";

const TIMEOUT_MS = 10_000;
/** Playlists may lead to other playlists, but not forever. */
const MAX_PLAYLISTS = 3;

/** Codec and proper MIME type by the types that stations send. */
const STREAM_TYPES = new Map([
	["audio/mpeg", ["MP3", "audio/mpeg"]],
	["audio/mp3", ["MP3", "audio/mpeg"]],
	["audio/aac", ["AAC", "audio/aac"]],
	["audio/aacp", ["AAC+", "audio/aac"]],
	["audio/x-aac", ["AAC", "audio/aac"]],
	["audio/ogg", ["OGG", "audio/ogg"]],
	["application/ogg", ["OGG", "audio/ogg"]],
	["audio/flac", ["FLAC", "audio/flac"]],
	["audio/x-flac", ["FLAC", "audio/flac"]],
] as const);

export const isAddress = (text: string) => /^https?:\/\//i.test(text);

/** The first address in an M3U or PLS playlist. */
function firstEntry(playlist: string, base: string): string {
	if (playlist.includes("#EXT-X-")) {
		throw new Error("HLS streams are not supported");
	}
	for (const line of playlist.split(/\r?\n/)) {
		// PLS: "File1=http://...", M3U: just the address.
		const entry = line.trim().replace(/^File\d+\s*=\s*/i, "");
		if (isAddress(entry)) return new URL(entry, base).href;
	}
	throw new Error("the playlist contains no stream address");
}

/** fetch() reads headers as Latin-1, but many stations send UTF-8. */
function decodeHeader(value: string): string {
	try {
		return new TextDecoder("utf-8", { fatal: true }).decode(
			Buffer.from(value, "latin1"),
		);
	} catch {
		return value;
	}
}

/** Connects to the address of a stream or playlist to find out what it is. */
export async function stationAt(
	address: string,
	signal: AbortSignal,
): Promise<Station> {
	let url = URL.parse(address)?.href;
	if (!url) throw new Error("not a valid address");

	for (let playlists = 0; playlists <= MAX_PLAYLISTS; playlists++) {
		const done = new AbortController();
		try {
			const response = await openStream(
				url,
				AbortSignal.any([signal, done.signal, AbortSignal.timeout(TIMEOUT_MS)]),
			);
			const { headers } = response;
			const type =
				headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ?? "";
			const stream = STREAM_TYPES.get(type as "audio/mpeg");
			if (stream) {
				const [codec, mimeType] = stream;
				const bitrate = Number.parseInt(headers.get("icy-br") ?? "", 10);
				const name = printable(decodeHeader(headers.get("icy-name") ?? ""));
				const genre = printable(decodeHeader(headers.get("icy-genre") ?? ""));
				return stationSchema.parse({
					id: url,
					name: name.trim() || new URL(url).host,
					url,
					mimeType,
					format: codec + (bitrate > 0 ? ` ${bitrate} kbit/s` : ""),
					country: "",
					tags: genre.trim(),
				});
			}
			const isPlaylist =
				/mpegurl|scpls/.test(type) ||
				/\.(m3u8?|pls)$/i.test(new URL(url).pathname);
			if (!isPlaylist) {
				throw new Error(
					`not a radio stream (${printable(type) || "unknown type"})`,
				);
			}
			url = firstEntry(await response.text(), url);
		} finally {
			// A stream has no end, so hang up.
			done.abort();
		}
	}
	throw new Error("too many nested playlists");
}
