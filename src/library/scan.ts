import type { Dirent } from "node:fs";
import { readdir, realpath, stat } from "node:fs/promises";
import { basename, dirname, extname, join, relative } from "node:path";
import { audioType } from "./audio.js";

export interface Track {
	path: string;
	/** File name without its extension. */
	title: string;
	/** Where the file is inside its library folder, e.g. "Artist/Album". */
	location: string;
	/** Normalized text that searches are matched against. */
	searchText: string;
}

export interface ScanResult {
	tracks: Track[];
	/** Subfolders that could not be read. */
	unreadable: number;
}

/** Drops control characters so file names can't send escape codes to the terminal. */
export const printable = (value: string) => value.replace(/\p{Cc}+/gu, " ");

/** macOS stores accents decomposed, so compare in one canonical form. */
const normalize = (value: string) => value.normalize("NFC").toLowerCase();

function toTrack(path: string, folder: string): Track {
	const inside = relative(folder, path);
	const parent = dirname(inside);
	return {
		path,
		title: printable(basename(path, extname(path))),
		location: printable(parent === "." ? basename(folder) : parent),
		searchText: normalize(inside),
	};
}

/** Finds all audio files below `folder`; throws if the folder itself can't be read. */
export async function scanFolder(
	folder: string,
	signal: AbortSignal,
): Promise<ScanResult> {
	const tracks: Track[] = [];
	let unreadable = 0;
	const root = { path: folder, real: await realpath(folder) };
	const pending = [root];
	// Real paths, so that symlink cycles end.
	const visited = new Set<string>();

	for (let dir = pending.pop(); dir; dir = pending.pop()) {
		signal.throwIfAborted();
		if (visited.has(dir.real)) continue;
		visited.add(dir.real);

		let entries: Dirent[];
		try {
			entries = await readdir(dir.path, { withFileTypes: true });
		} catch (error) {
			if (dir === root) throw error;
			unreadable++;
			continue;
		}

		for (const entry of entries) {
			if (entry.name.startsWith(".")) continue;
			const path = join(dir.path, entry.name);
			let real = join(dir.real, entry.name);
			let target: Pick<Dirent, "isDirectory" | "isFile"> = entry;
			if (entry.isSymbolicLink()) {
				try {
					target = await stat(path);
					real = await realpath(path);
				} catch {
					continue; // Dangling link.
				}
			}
			if (target.isDirectory()) {
				pending.push({ path, real });
			} else if (target.isFile() && audioType(entry.name)) {
				tracks.push(toTrack(path, folder));
			}
		}
	}
	return { tracks, unreadable };
}

type Matcher = (text: string) => boolean;

const splitWords = (value: string) => value.split(/\s+/).filter(Boolean);

/** Matches text with every word, in any order, and none of the words prefixed with "!". */
function wordsMatcher(value: string): Matcher {
	const words = splitWords(value);
	const included = words.filter((word) => !word.startsWith("!"));
	const excluded = words
		.filter((word) => word.startsWith("!"))
		.map((word) => word.slice(1))
		.filter(Boolean); // A lone "!" is a term still being typed.
	return (text) =>
		included.every((word) => text.includes(word)) &&
		!excluded.some((word) => text.includes(word));
}

/**
 * Commas separate alternatives, of which one has to match. A term starting
 * with "!" is no alternative: as a whole, it excludes tracks from all results.
 */
function queryMatcher(query: string): Matcher {
	if (!query.includes(",")) return wordsMatcher(query);

	const terms = query
		.split(",")
		.map((term) => term.trim())
		.filter(Boolean);
	const included = terms
		.filter((term) => !term.startsWith("!"))
		.map(wordsMatcher);
	const excluded = terms
		.filter((term) => term.startsWith("!"))
		// "!live !remix" excludes both, even without a comma in between.
		.flatMap((term) => term.slice(1).split(/\s+!/))
		.map(splitWords)
		.filter((words) => words.length > 0);
	return (text) =>
		(included.length === 0 || included.some((matches) => matches(text))) &&
		!excluded.some((words) => words.every((word) => text.includes(word)));
}

/** Tracks whose path inside the library folder matches the query. */
export function searchTracks(tracks: Track[], query: string): Track[] {
	const matches = queryMatcher(normalize(query));
	return tracks.filter((track) => matches(track.searchText));
}
