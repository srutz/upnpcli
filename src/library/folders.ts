import { statSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, relative, resolve, sep } from "node:path";

/** Turns what the user typed or pasted into an absolute path. */
export function expandPath(input: string): string {
	// Terminals quote paths that are dropped onto them.
	const path = input.trim().replace(/^(['"])(.*)\1$/, "$2");
	return resolve(path.replace(/^~(?=$|[\\/])/, () => homedir()));
}

/** Whether `path` is `parent` or inside of it. */
export function contains(parent: string, path: string): boolean {
	const rest = relative(parent, path);
	return rest !== ".." && !rest.startsWith(`..${sep}`) && !isAbsolute(rest);
}

/** Returns why `path` can't be added to `folders`, or undefined if it can. */
export function folderProblem(
	path: string,
	folders: string[],
): string | undefined {
	const covering = folders.find((folder) => contains(folder, path));
	if (covering === path) return "This folder is already in the library.";
	if (covering) return `Already included through ${covering}.`;
	try {
		if (!statSync(path).isDirectory()) return "This is not a folder.";
	} catch (error) {
		const { code, message } = error as NodeJS.ErrnoException;
		return code === "ENOENT" ? "No such folder." : message;
	}
	return undefined;
}

/** Splits after the last separator: "~/Mus" -> ["~/", "Mus"]. */
function splitPath(input: string): [parent: string, name: string] {
	const end =
		Math.max(
			input.lastIndexOf("/"),
			sep === "\\" ? input.lastIndexOf("\\") : -1,
		) + 1;
	return [input.slice(0, end), input.slice(end)];
}

/** Names of the folders that could complete the typed path. */
export async function suggestFolders(input: string): Promise<string[]> {
	const [parent, name] = splitPath(input);
	const prefix = name.toLowerCase();
	try {
		const entries = await readdir(expandPath(parent || "."), {
			withFileTypes: true,
		});
		return entries
			.filter((entry) => entry.isDirectory() || entry.isSymbolicLink())
			.map((entry) => entry.name)
			.filter(
				(entry) =>
					entry.toLowerCase().startsWith(prefix) &&
					(name.startsWith(".") || !entry.startsWith(".")),
			)
			.sort((a, b) => a.localeCompare(b));
	} catch {
		return [];
	}
}

/** Extends the typed path as far as the suggestions agree. */
export function completePath(input: string, suggestions: string[]): string {
	const [first, ...others] = suggestions;
	if (first === undefined) return input;
	const [parent, name] = splitPath(input);
	if (others.length === 0) return `${parent}${first}${sep}`;

	let length = first.length;
	for (const other of others) {
		while (!other.startsWith(first.slice(0, length))) length--;
	}
	return length > name.length ? parent + first.slice(0, length) : input;
}
