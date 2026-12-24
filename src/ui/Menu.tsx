import { Box, Text, useWindowSize } from "ink";
import { type ReactNode, useContext, useState } from "react";
import { ScreenContext, useScreenInput } from "./screen.js";

export interface MenuItem<T> {
	value: T;
	label: string;
	hint?: string;
}

/** Fits "1:02:05" and a gap. */
const DETAIL_WIDTH = 9;
/** Cursor and the margins of the app. */
const EDGE_WIDTH = 4;

const longest = (texts: (string | undefined)[]) =>
	// Not Math.max(...): a music library can exceed the argument limit.
	texts.reduce<number>((width, text) => Math.max(width, text?.length ?? 0), 0);

interface Props<T> {
	items: MenuItem<T>[];
	initialValue?: T;
	/** Set when a text input is shown as well: leaves letters and ← to it. */
	typing?: boolean;
	/** Rows the screen shows above the menu, if more than two or three. */
	rowsAbove?: number;
	/** Short column after the label; labels then use all the width there is. */
	detail?: (value: T) => ReactNode;
	onSelect: (value: T) => void;
	onBack?: () => void;
}

/** Vertical list navigated with the arrow keys (or j/k) and page up/down; scrolls if needed. */
export function Menu<T extends string>({
	items,
	initialValue,
	typing = false,
	rowsAbove = 0,
	detail,
	onSelect,
	onBack,
}: Props<T>) {
	// Track the value rather than the index: lists can change during a scan.
	const [selected, setSelected] = useState(initialValue);
	const { rows, columns } = useWindowSize();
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
	let maxLabelWidth = 40;
	if (detail) {
		const free = columns - EDGE_WIDTH - DETAIL_WIDTH;
		const hintWidth = Math.min(
			longest(items.map((item) => item.hint)),
			Math.floor(columns * 0.3),
		);
		// On narrow terminals the hint gives way first.
		maxLabelWidth = Math.max(Math.min(40, free), free - hintWidth);
	}
	const labelWidth = Math.min(
		maxLabelWidth,
		longest(items.map((item) => item.label)) + 2,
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
						{detail && (
							<Box
								width={DETAIL_WIDTH}
								paddingRight={2}
								flexShrink={0}
								justifyContent="flex-end"
							>
								{detail(item.value)}
							</Box>
						)}
						<Text dimColor wrap="truncate">
							{item.hint}
						</Text>
					</Box>
				);
			})}
		</Box>
	);
}
