import { Box, Text, useInput, useWindowSize } from "ink";
import type { NowPlaying, Player } from "../player/player.js";
import { formatTime, VOLUME_STEP } from "./format.js";

interface Props {
	current: NowPlaying;
	player: Player;
	/** Whether the controls have the keyboard. */
	focused: boolean;
	/** Keys that work while the controls are not focused. */
	hint: string;
	onLeave: () => void;
}

/** Terminal rows the controls take up. */
export const CONTROLS_ROWS = 5;

const SEEK_SECONDS = 10;

const ICONS = { starting: "…", playing: "▶", paused: "⏸" };

export function PlayerControls({
	current,
	player,
	focused,
	hint,
	onLeave,
}: Props) {
	const { columns } = useWindowSize();
	const { track, device, status, position, duration, volume } = current;

	useInput(
		(input, key) => {
			if (key.escape || key.tab) onLeave();
			else if (input === " " || input === "p" || key.return)
				player.togglePause();
			else if (input === "s") player.stop();
			else if (key.leftArrow) player.seekBy(-SEEK_SECONDS);
			else if (key.rightArrow) player.seekBy(SEEK_SECONDS);
			else if (key.upArrow || input === "+") player.changeVolume(VOLUME_STEP);
			else if (key.downArrow || input === "-")
				player.changeVolume(-VOLUME_STEP);
		},
		{ isActive: focused },
	);

	const barWidth = Math.max(10, Math.min(50, columns - 40));
	const played = duration
		? Math.round(Math.min(1, (position ?? 0) / duration) * barWidth)
		: 0;

	return (
		<Box
			flexDirection="column"
			flexShrink={0}
			borderStyle="round"
			borderColor={focused ? "cyan" : "gray"}
			paddingX={1}
		>
			<Text wrap="truncate">
				<Text color="cyan">{ICONS[status]} </Text>
				<Text bold>{track.title}</Text>
				<Text dimColor> on {device.name}</Text>
			</Text>
			<Text wrap="truncate">
				<Text color="cyan">{"━".repeat(played)}</Text>
				<Text dimColor>{"─".repeat(barWidth - played)}</Text>{" "}
				{position === undefined ? "–:––" : formatTime(position)}
				{duration ? ` / ${formatTime(duration)}` : ""}
				{volume !== undefined && <Text dimColor> · volume {volume}</Text>}
			</Text>
			<Text dimColor wrap="truncate">
				{focused
					? "space pause/resume · ←→ seek · ↑↓ volume · s stop · esc leave"
					: hint}
			</Text>
		</Box>
	);
}
