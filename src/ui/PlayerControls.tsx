import { Box, Text, useInput, useWindowSize } from "ink";
import type { ReactNode } from "react";
import type { NowPlaying, Player } from "../player/player.js";
import type { UpnpDevice } from "../upnp/description.js";
import { Equalizer } from "./Equalizer.js";
import { formatTime, VOLUME_STEP } from "./format.js";
import { isVolumeKey } from "./screen.js";
import { useDeviceControl } from "./useDeviceControl.js";

interface Props {
	/** What we play, if anything. */
	current?: NowPlaying;
	/** What we played last. */
	last?: NowPlaying;
	/** The device to control while we play nothing. */
	idleDevice?: UpnpDevice;
	player: Player;
	/** Height of the equalizer; 0 hides it. */
	equalizerRows: number;
	loudness: number;
	/** Whether the controls have the keyboard. */
	focused: boolean;
	/** Keys that work while the controls are not focused. */
	hint: string;
	onLeave: () => void;
}

/** Terminal rows the controls take up, without the equalizer. */
export const CONTROLS_ROWS = 5;

/** How far ← and → skip. */
export const SEEK_SECONDS = 15;

/** Always visible: controls our playback, or else whatever a device is doing. */
export function PlayerControls({
	current,
	last,
	idleDevice,
	player,
	equalizerRows,
	...panel
}: Props) {
	if (current) {
		const { media, device, status, position, duration, volume } = current;
		return (
			<Panel
				{...panel}
				icon={ICONS[status]}
				title={media.title}
				deviceName={device.name}
				live={media.live}
				position={position}
				duration={duration}
				volume={volume}
				onToggle={() => player.togglePause()}
				onStop={() => player.stop()}
				onSeek={(seconds) => player.seekBy(seconds)}
				onVolume={(change) => player.changeVolume(change)}
			>
				{equalizerRows > 0 && (
					<Equalizer current={current} height={equalizerRows} />
				)}
			</Panel>
		);
	}
	if (idleDevice) {
		return (
			<IdleControls
				key={idleDevice.udn}
				{...panel}
				device={idleDevice}
				last={last}
				player={player}
			/>
		);
	}
	return (
		<Panel
			{...panel}
			icon={ICONS.stopped}
			title="Nothing playing"
			error="Choose a favorite music device in the settings to control it here"
		/>
	);
}

type PanelState = Pick<Props, "loudness" | "focused" | "hint" | "onLeave">;

interface IdleProps extends PanelState {
	device: UpnpDevice;
	last?: NowPlaying;
	player: Player;
}

/** Follows a device that we are not playing on; another app may be. */
function IdleControls({ device, last, player, ...panel }: IdleProps) {
	const control = useDeviceControl(device);
	const { info, volume, error } = control;
	const playing = info?.state === "PLAYING";
	const paused = info?.state === "PAUSED_PLAYBACK";
	const active = playing || paused;

	const onToggle = () => {
		if (playing) control.pause();
		else if (paused) control.play();
		// The device can't repeat it by itself: we no longer serve it.
		else if (last) player.play(last.media, device);
		else control.play();
	};

	return (
		<Panel
			{...panel}
			icon={playing ? ICONS.playing : paused ? ICONS.paused : ICONS.stopped}
			title={
				active
					? info.title || "Unknown title"
					: (last?.media.title ?? "Nothing playing")
			}
			deviceName={device.name}
			position={active ? info.position : undefined}
			duration={active ? info.duration : undefined}
			volume={volume}
			error={error}
			onToggle={onToggle}
			onStop={control.stop}
			onSeek={control.seekBy}
			onVolume={control.changeVolume}
		/>
	);
}

const ICONS = { starting: "…", playing: "▶", paused: "⏸", stopped: "■" };

interface PanelProps extends PanelState {
	icon: string;
	title: string;
	deviceName?: string;
	live?: boolean;
	position?: number;
	duration?: number;
	volume?: number;
	/** Shown instead of the keys. */
	error?: string;
	onToggle?: () => void;
	onStop?: () => void;
	onSeek?: (seconds: number) => void;
	onVolume?: (change: number) => void;
	/** Shown above everything else. */
	children?: ReactNode;
}

function Panel({
	loudness,
	focused,
	hint,
	onLeave,
	icon,
	title,
	deviceName,
	live = false,
	position,
	duration,
	volume,
	error,
	onToggle,
	onStop,
	onSeek,
	onVolume,
	children,
}: PanelProps) {
	const { columns } = useWindowSize();

	useInput((input, key) => {
		if (isVolumeKey(input, key)) {
			onVolume?.(input === "p" ? VOLUME_STEP : -VOLUME_STEP);
		}
	});
	useInput(
		(input, key) => {
			if (isVolumeKey(input, key)) return;
			if (key.escape || key.tab) onLeave();
			else if (input === " " || input === "p" || key.return) onToggle?.();
			else if (input === "s") onStop?.();
			else if (key.leftArrow) onSeek?.(-SEEK_SECONDS);
			else if (key.rightArrow) onSeek?.(SEEK_SECONDS);
			else if (key.upArrow || input === "+") onVolume?.(VOLUME_STEP);
			else if (key.downArrow || input === "-") onVolume?.(-VOLUME_STEP);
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
			{children}
			<Text wrap="truncate">
				<Text color="cyan">{icon} </Text>
				<Text bold>{title}</Text>
				{deviceName && <Text dimColor> on {deviceName}</Text>}
			</Text>
			<Text wrap="truncate">
				{live ? (
					<Text color="red">● live</Text>
				) : (
					<>
						<Text color="cyan">{"━".repeat(played)}</Text>
						<Text dimColor>{"─".repeat(barWidth - played)}</Text>
					</>
				)}{" "}
				{position === undefined ? "–:––" : formatTime(position)}
				{duration ? ` / ${formatTime(duration)}` : ""}
				<Text dimColor> · volume {volume ?? "–"}</Text>
				{loudness > 0 && <Text color="magenta"> · loudness {loudness}</Text>}
			</Text>
			{error ? (
				<Text color="yellow" wrap="truncate">
					{error}
				</Text>
			) : (
				// Never empty, which would change the height.
				<Text dimColor wrap="truncate">
					{(focused
						? `space play/pause · ${live ? "" : "←→ seek · "}↑↓ volume · b loudness · s stop · esc leave`
						: hint) || " "}
				</Text>
			)}
		</Box>
	);
}
