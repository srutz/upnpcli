import { basename } from "node:path";
import { Box, Text } from "ink";
import { useEffect, useState } from "react";
import { type FoundFolder, findMusicFolders } from "../library/find.js";
import { contains } from "../library/folders.js";
import { printable } from "../library/scan.js";
import { trackCount } from "./LibraryScreen.js";
import { Menu } from "./Menu.js";

interface Props {
	paths: string[];
	onAdd: (path: string) => void;
	onRemove: (path: string) => void;
	onBack: () => void;
}

const PROGRESS_MS = 200;

export function FindFoldersScreen({ paths, onAdd, onRemove, onBack }: Props) {
	const [found, setFound] = useState<FoundFolder[]>();
	const [searched, setSearched] = useState(0);
	const [error, setError] = useState<string>();

	useEffect(() => {
		const controller = new AbortController();
		const { signal } = controller;
		let shownAt = 0;
		findMusicFolders(signal, (count) => {
			if (signal.aborted || Date.now() - shownAt < PROGRESS_MS) return;
			shownAt = Date.now();
			setSearched(count);
		}).then(
			(folders) => {
				if (!signal.aborted) setFound(folders);
			},
			(e) => {
				if (!signal.aborted)
					setError(e instanceof Error ? e.message : String(e));
			},
		);
		return () => controller.abort();
	}, []);

	const status = error
		? `Search failed: ${error}`
		: !found
			? `Searching your home folder and other drives… ${searched} folders`
			: found.length === 0
				? "No folders with music found."
				: "Press enter to add a folder to the library, or to take it out again.";

	return (
		<Box flexDirection="column">
			<Text color={error ? "red" : undefined} dimColor={!error}>
				{status}
			</Text>
			<Menu
				items={(found ?? []).map(({ path, tracks }) => {
					const included = paths.some((p) => contains(p, path));
					return {
						value: path,
						label: `${included ? "✓" : "+"} ${printable(basename(path))}`,
						hint: `${trackCount(tracks)} · ${printable(path)}`,
					};
				})}
				onSelect={(path) => {
					if (paths.includes(path)) onRemove(path);
					else if (!paths.some((p) => contains(p, path))) onAdd(path);
				}}
				onBack={onBack}
			/>
		</Box>
	);
}
