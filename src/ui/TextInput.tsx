import { Box, Text } from "ink";
import type { Dispatch, SetStateAction } from "react";
import { useScreenInput } from "./screen.js";

interface Props {
	label: string;
	value: string;
	placeholder?: string;
	/** Takes an updater, so that no keystroke is lost when several arrive at once. */
	onChange: Dispatch<SetStateAction<string>>;
}

/** Single-line input; editing happens at the end of the text. */
export function TextInput({ label, value, placeholder, onChange }: Props) {
	useScreenInput((input, key) => {
		if (key.backspace || key.delete) {
			onChange((text) => [...text].slice(0, -1).join(""));
		} else if (key.ctrl && input === "u") {
			onChange("");
		} else if (!key.ctrl && !key.meta) {
			const typed = input.replace(/\p{Cc}+/gu, "");
			if (typed) onChange((text) => text + typed);
		}
	});

	return (
		<Box>
			<Text color="cyan">{label} </Text>
			<Text wrap="truncate-start">
				{value}
				<Text inverse> </Text>
				{!value && <Text dimColor>{placeholder}</Text>}
			</Text>
		</Box>
	);
}
