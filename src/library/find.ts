import type { Dirent } from "node:fs";
import { readdir, realpath, stat } from "node:fs/promises";
import { homedir, userInfo } from "node:os";
import { join } from "node:path";
import { audioType } from "./audio.js";
import { contains } from "./folders.js";

export interface FoundFolder {
	path: string;
	/** Audio files in the folder and everything below it. */
	tracks: number;
}

interface Node {
	path: string;
	parent?: Node;
	children: Node[];
	/** Has audio files of its own, not just in subfolders. */
	direct: boolean;
	audio: number;
	files: number;
}

const SKIPPED = new Set([
	"node_modules",
	"AppData",
	"$RECYCLE.BIN",
	"System Volume Information",
]);

/** Folders read at the same time. */
const BATCH = 64;

/** The home directory and the places where other drives show up. */
function searchRoots(): string[] {
	const home = homedir();
	if (process.platform === "win32") {
		const drives = [..."DEFGHIJKLMNOPQRSTUVWXYZ"].map((d) => `${d}:\\`);
		return [home, ...drives.filter((drive) => !contains(drive, home))];
	}
	if (process.platform === "darwin") return [home, "/Volumes"];
	const { username } = userInfo();
	return [home, `/media/${username}`, `/run/media/${username}`, "/mnt"];
}

const newNode = (path: string, parent?: Node): Node => ({
	path,
	parent,
	children: [],
	direct: false,
	audio: 0,
	files: 0,
});

/** Reads one folder into its node; unreadable folders count as empty. */
async function readNode(node: Node, home: string): Promise<void> {
	let entries: Dirent[];
	try {
		entries = await readdir(node.path, { withFileTypes: true });
	} catch {
		return;
	}
	const isHome = node.path === home;
	for (const entry of entries) {
		const { name } = entry;
		if (name.startsWith(".") || SKIPPED.has(name)) continue;
		if (isHome && name === "Library" && process.platform === "darwin") continue;

		const path = join(node.path, name);
		if (entry.isDirectory()) {
			node.children.push(newNode(path, node));
		} else if (entry.isFile()) {
			node.files++;
			if (audioType(name)) {
				node.audio++;
				node.direct = true;
			}
		} else if (isHome && entry.isSymbolicLink()) {
			// ~/Music is often a link to another drive. Links elsewhere are ignored.
			try {
				const real = await realpath(path);
				const covered = searchRoots().some((root) => contains(root, real));
				if (
					!covered &&
					!contains(real, home) &&
					(await stat(real)).isDirectory()
				) {
					node.children.push(newNode(path, node));
				}
			} catch {
				// Dangling link.
			}
		}
	}
}

/**
 * The topmost folders that are about music: those with audio files of their own
 * and those where at least half of all files are audio (the rest being covers etc.).
 */
function musicFolders(node: Node): Node[] {
	if (node.audio === 0) return [];
	if (node.parent && (node.direct || node.audio * 2 >= node.files)) {
		return [node];
	}
	return node.children.flatMap(musicFolders);
}

/** Searches this computer for folders containing music, largest first. */
export async function findMusicFolders(
	signal: AbortSignal,
	onProgress: (searched: number) => void,
): Promise<FoundFolder[]> {
	const home = homedir();
	const roots = searchRoots().map((path) => newNode(path));
	const pending = [...roots];
	const nodes: Node[] = [];

	while (pending.length > 0) {
		signal.throwIfAborted();
		const batch = pending.splice(-BATCH);
		await Promise.all(batch.map((node) => readNode(node, home)));
		for (const node of batch) {
			nodes.push(node);
			for (const child of node.children) pending.push(child);
		}
		onProgress(nodes.length);
	}
	signal.throwIfAborted();

	// Parents come before their children, so going backwards sums up whole trees.
	for (const node of nodes.reverse()) {
		if (!node.parent) continue;
		node.parent.audio += node.audio;
		node.parent.files += node.files;
	}

	return roots
		.flatMap(musicFolders)
		.map(({ path, audio }) => ({ path, tracks: audio }))
		.sort((a, b) => b.tracks - a.tracks || a.path.localeCompare(b.path));
}
