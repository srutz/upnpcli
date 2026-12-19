import { basename } from "node:path";
import { Box, Text } from "ink";
import { useState } from "react";
import { printable } from "../library/scan.js";
import { Menu } from "./Menu.js";
import type { FolderState, Library } from "./useLibrary.js";

interface Props {
	paths: string[];
	library: Library;
	onSearch: () => void;
	onAdd: () => void;
	onFind: () => void;
	onRemove: (path: string) => void;
	onBack: () => void;
}

// Folder entries use their absolute path as value, so these can't clash.
const SEARCH = "search";
const ADD = "add";
const FIND = "find";

export const trackCount = (count: number) =>
	`${count} ${count === 1 ? "track" : "tracks"}`;

function folderHint(folder: FolderState | undefined): string {
	if (!folder || folder.scanning) return "scanning…";
	if (folder.error) return `unavailable: ${printable(folder.error)}`;
	const unreadable =
		folder.unreadable > 0
			? ` (${folder.unreadable} unreadable subfolders)`
			: "";
	return trackCount(folder.tracks.length) + unreadable;
}

export function LibraryScreen({
	paths,
	library,
	onSearch,
	onAdd,
	onFind,
	onRemove,
	onBack,
}: Props) {
	const [openPath, setOpenPath] = useState<string>();
	const [lastValue, setLastValue] = useState<string>();

	if (openPath !== undefined) {
		return (
			<Box flexDirection="column">
				<Text bold>{printable(openPath)}</Text>
				<Menu
					key="folder"
					items={[
						{ value: "keep", label: "Keep in library" },
						{
							value: "remove",
							label: "Remove from library",
							hint: "does not delete any files",
						},
					]}
					onSelect={(action) => {
						if (action === "remove") onRemove(openPath);
						setOpenPath(undefined);
					}}
					onBack={() => setOpenPath(undefined)}
				/>
			</Box>
		);
	}

	return (
		<Box flexDirection="column">
			{paths.length === 0 && (
				<Text dimColor>Add the folders where you keep your music.</Text>
			)}
			<Menu
				key="library"
				items={[
					...(paths.length > 0
						? [
								{
									value: SEARCH,
									label: "Search music",
									hint: trackCount(library.tracks.length),
								},
							]
						: []),
					{ value: ADD, label: "Add folder…" },
					{
						value: FIND,
						label: "Find music folders",
						hint: "searches this computer",
					},
					...paths.map((path) => ({
						value: path,
						label: printable(basename(path) || path),
						hint: `${folderHint(library.folders[path])} · ${printable(path)}`,
					})),
				]}
				initialValue={lastValue}
				onSelect={(value) => {
					if (value === SEARCH) onSearch();
					else if (value === ADD) onAdd();
					else if (value === FIND) onFind();
					else {
						setLastValue(value);
						setOpenPath(value);
					}
				}}
				onBack={onBack}
			/>
		</Box>
	);
}
