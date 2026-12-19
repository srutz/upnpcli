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

/** Tracks whose path contains every word of the query, in any order. */
export function searchTracks(tracks: Track[], query: string): Track[] {
	const words = normalize(query).split(/\s+/).filter(Boolean);
	if (words.length === 0) return tracks;
	return tracks.filter((track) =>
		words.every((word) => track.searchText.includes(word)),
	);
}
