import { Box, Text, useWindowSize } from "ink";
import { useContext, useState } from "react";
import { ScreenContext, useScreenInput } from "./screen.js";

export interface MenuItem<T> {
	value: T;
	label: string;
	hint?: string;
}

interface Props<T> {
	items: MenuItem<T>[];
	initialValue?: T;
	/** Set when a text input is shown as well: leaves letters and ← to it. */
	typing?: boolean;
	/** Rows the screen shows above the menu, if more than two or three. */
	rowsAbove?: number;
	onSelect: (value: T) => void;
	onBack?: () => void;
}

/** Vertical list navigated with the arrow keys (or j/k) and page up/down; scrolls if needed. */
export function Menu<T extends string>({
	items,
	initialValue,
	typing = false,
	rowsAbove = 0,
	onSelect,
	onBack,
}: Props<T>) {
	// Track the value rather than the index: lists can change during a scan.
	const [selected, setSelected] = useState(initialValue);
	const { rows } = useWindowSize();
	const { reservedRows, seeking } = useContext(ScreenContext);

	const index = Math.max(
		0,
		items.findIndex((item) => item.value === selected),
	);

	const visible = Math.max(3, rows - reservedRows - rowsAbove);

	useScreenInput((input, key) => {
		const move = (to: number) => setSelected(items[to]?.value);
		if (key.upArrow || (!typing && input === "k")) {
			move((index - 1 + items.length) % items.length);
		} else if (key.downArrow || (!typing && input === "j")) {
			move((index + 1) % items.length);
		} else if (key.pageUp) {
			move(Math.max(0, index - visible));
		} else if (key.pageDown) {
			move(Math.min(items.length - 1, index + visible));
		} else if (key.home) {
			move(0);
		} else if (key.end) {
			move(items.length - 1);
		} else if (key.return) {
			const item = items[index];
			if (item) onSelect(item.value);
		} else if (key.escape || (!typing && !seeking && key.leftArrow)) {
			onBack?.();
		}
	});

	const start = Math.max(
		0,
		Math.min(index - Math.floor(visible / 2), items.length - visible),
	);
	const shown = items.slice(start, start + visible);
	const labelWidth = Math.min(
		40,
		// Not Math.max(...): a music library can exceed the argument limit.
		items.reduce((width, item) => Math.max(width, item.label.length), 0) + 2,
	);

	return (
		<Box flexDirection="column">
			{shown.map((item) => {
				const active = item === items[index];
				return (
					<Box key={item.value}>
						<Box flexShrink={0}>
							<Text color="cyan">{active ? "❯ " : "  "}</Text>
						</Box>
						<Box width={labelWidth} paddingRight={2} flexShrink={0}>
							<Text
								wrap="truncate"
								bold={active}
								color={active ? "cyan" : undefined}
							>
								{item.label}
							</Text>
						</Box>
						<Text dimColor wrap="truncate">
							{item.hint}
						</Text>
					</Box>
				);
			})}
		</Box>
	);
}
