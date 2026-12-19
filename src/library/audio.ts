import { extname } from "node:path";

const AUDIO_TYPES = new Map([
	[".aac", "audio/aac"],
	[".aif", "audio/aiff"],
	[".aiff", "audio/aiff"],
	[".alac", "audio/mp4"],
	[".ape", "audio/x-ape"],
	[".dff", "audio/x-dff"],
	[".dsf", "audio/x-dsf"],
	[".flac", "audio/flac"],
	[".m4a", "audio/mp4"],
	[".m4b", "audio/mp4"],
	[".mka", "audio/x-matroska"],
	[".mp3", "audio/mpeg"],
	[".oga", "audio/ogg"],
	[".ogg", "audio/ogg"],
	[".opus", "audio/ogg"],
	[".wav", "audio/wav"],
	[".wma", "audio/x-ms-wma"],
	[".wv", "audio/x-wavpack"],
]);

/** MIME type of an audio file, judged by its extension; undefined for other files. */
export const audioType = (path: string): string | undefined =>
	AUDIO_TYPES.get(extname(path).toLowerCase());
