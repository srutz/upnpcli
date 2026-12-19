import { z } from "zod";
import { printable } from "../library/scan.js";

export const stationSchema = z.object({
	id: z.string(),
	name: z.string(),
	url: z.url({ protocol: /^https?$/ }),
	mimeType: z.string(),
	/** For display, e.g. "MP3 128 kbit/s". */
	format: z.string(),
	country: z.string(),
	tags: z.string(),
});

export type Station = z.infer<typeof stationSchema>;

/** Community directory of radio stations: https://www.radio-browser.info */
const API = "https://all.api.radio-browser.info/json/stations/search";
const TIMEOUT_MS = 10_000;
const LIMIT = 100;

/** Codecs as named by the directory. Others, such as video, are left out. */
const CODEC_TYPES = new Map([
	["MP3", "audio/mpeg"],
	["AAC", "audio/aac"],
	["AAC+", "audio/aac"],
	["OGG", "audio/ogg"],
	["FLAC", "audio/flac"],
]);

const entrySchema = z.object({
	stationuuid: z.string(),
	name: z.string(),
	url_resolved: z.string(),
	codec: z.string(),
	bitrate: z.number(),
	country: z.string(),
	countrycode: z.string(),
	tags: z.string(),
	clickcount: z.number(),
	hls: z.number(),
});

type Entry = z.infer<typeof entrySchema>;

const regions = new Intl.DisplayNames("en", { type: "region" });

/** The directory has long official names, so prefer e.g. "United States". */
const countryName = ({ country, countrycode }: Entry) =>
	(/^[A-Z]{2}$/.test(countrycode) && regions.of(countrycode)) ||
	printable(country);

/** Undefined for stations that can't be played. */
function toStation(entry: Entry): Station | undefined {
	const mimeType = CODEC_TYPES.get(entry.codec);
	// HLS is a playlist of short files rather than one stream.
	if (!mimeType || entry.hls) return undefined;
	const station = stationSchema.safeParse({
		id: entry.stationuuid,
		name: printable(entry.name).trim() || "Unnamed station",
		url: entry.url_resolved,
		mimeType,
		format: entry.codec + (entry.bitrate > 0 ? ` ${entry.bitrate} kbit/s` : ""),
		country: countryName(entry),
		tags: printable(entry.tags).split(",").filter(Boolean).join(", "),
	});
	return station.data;
}

async function fetchEntries(
	filter: Record<string, string>,
	signal: AbortSignal,
): Promise<Entry[]> {
	const query = new URLSearchParams({
		...filter,
		hidebroken: "true",
		order: "clickcount",
		reverse: "true",
		limit: String(LIMIT),
	});
	const response = await fetch(`${API}?${query}`, {
		signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
	});
	if (!response.ok) throw new Error(`HTTP ${response.status}`);
	return z.array(entrySchema).parse(await response.json());
}

/** Stations whose name or genre contains the query, or the most popular ones if it is empty. */
export async function searchStations(
	query: string,
	signal: AbortSignal,
): Promise<Station[]> {
	const text = query.trim();
	const filters: Record<string, string>[] = text
		? [{ name: text }, { tag: text.toLowerCase() }]
		: [{}];
	const results = await Promise.all(
		filters.map((filter) => fetchEntries(filter, signal)),
	);
	const entries = new Map(
		results.flat().map((entry) => [entry.stationuuid, entry]),
	);
	return [...entries.values()]
		.sort((a, b) => b.clickcount - a.clickcount)
		.map(toStation)
		.filter((station) => station !== undefined);
}
