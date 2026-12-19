import { Box, Text } from "ink";
import { useEffect, useState } from "react";
import {
	completePath,
	expandPath,
	folderProblem,
	suggestFolders,
} from "../library/folders.js";
import { printable } from "../library/scan.js";
import { useScreenInput } from "./screen.js";
import { TextInput } from "./TextInput.js";

interface Props {
	paths: string[];
	onAdd: (path: string) => void;
	onBack: () => void;
}

const MAX_SUGGESTIONS = 8;

export function AddFolderScreen({ paths, onAdd, onBack }: Props) {
	const [value, setValue] = useState("");
	const [problem, setProblem] = useState<string>();
	const [suggestions, setSuggestions] = useState<string[]>([]);
	// Before anything is typed, offer the folders in the home directory.
	const typed = value || "~/";

	useEffect(() => {
		let current = true;
		setProblem(undefined);
		setSuggestions([]);
		void suggestFolders(typed).then((names) => {
			if (current) setSuggestions(names);
		});
		return () => {
			current = false;
		};
	}, [typed]);

	useScreenInput((_input, key) => {
		if (key.escape) {
			onBack();
		} else if (key.tab) {
			setValue(completePath(typed, suggestions));
		} else if (key.return && value.trim()) {
			const path = expandPath(value);
			const found = folderProblem(path, paths);
			if (found) setProblem(found);
			else onAdd(path);
		}
	});

	const hidden = suggestions.length - MAX_SUGGESTIONS;

	return (
		<Box flexDirection="column">
			<TextInput
				label="Folder:"
				value={value}
				placeholder="~/Music"
				onChange={setValue}
			/>
			{problem && <Text color="red">{printable(problem)}</Text>}
			<Box flexDirection="column" marginTop={1}>
				{suggestions.slice(0, MAX_SUGGESTIONS).map((name) => (
					<Text key={name} dimColor wrap="truncate">
						{"  "}
						{printable(name)}
					</Text>
				))}
				{hidden > 0 && <Text dimColor> … {hidden} more</Text>}
			</Box>
		</Box>
	);
}
