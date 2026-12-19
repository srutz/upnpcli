import { Box, Text } from "ink";
import { hasPlaybackControl } from "../upnp/avtransport.js";
import { describeKind, type UpnpDevice } from "../upnp/description.js";
import { formatTime, VOLUME_STEP } from "./format.js";
import { Menu } from "./Menu.js";
import { useScreenInput } from "./screen.js";
import { type DeviceControl, useDeviceControl } from "./useDeviceControl.js";

interface Props {
	device: UpnpDevice;
	onBack: () => void;
}

export function DeviceDetails({ device, onBack }: Props) {
	const rows = [
		["Type", describeKind(device)],
		["Manufacturer", device.manufacturer],
		["Model", device.model],
		["Address", new URL(device.location).host],
		["ID", device.udn],
		[
			"Services",
			// "urn:schemas-upnp-org:service:AVTransport:1" -> "AVTransport"
			[...new Set(device.services.map((s) => s.type.split(":")[3] ?? s.type))]
				.filter(Boolean)
				.join(", "),
		],
	] as const;

	return (
		<Box flexDirection="column">
			<Text bold>{device.name}</Text>
			{rows.map(([label, value]) => (
				<Box key={label}>
					<Box width={14} flexShrink={0}>
						<Text dimColor>{label}</Text>
					</Box>
					<Text wrap="truncate">{value || "–"}</Text>
				</Box>
			))}
			{hasPlaybackControl(device) ? (
				<Controls device={device} onBack={onBack} />
			) : (
				// Nothing to choose, but it handles the keys for going back.
				<Menu items={[]} onSelect={() => {}} onBack={onBack} />
			)}
		</Box>
	);
}

const STATES: Record<string, string> = {
	PLAYING: "Playing",
	PAUSED_PLAYBACK: "Paused",
	STOPPED: "Stopped",
	TRANSITIONING: "Loading…",
	NO_MEDIA_PRESENT: "Nothing to play",
};

function describeState({ info }: DeviceControl): string {
	if (!info) return "Asking the device…";
	const state = STATES[info.state] ?? (info.state || "Unknown");
	if (info.state !== "PLAYING" && info.state !== "PAUSED_PLAYBACK") {
		return state;
	}
	const time =
		info.position === undefined
			? ""
			: ` · ${formatTime(info.position)}${info.duration ? ` / ${formatTime(info.duration)}` : ""}`;
	return `${state}${info.title ? ` ${info.title}` : ""}${time}`;
}

function Controls({ device, onBack }: Props) {
	const control = useDeviceControl(device);
	const { volume, error } = control;

	useScreenInput((input) => {
		if (input === "+") control.changeVolume(VOLUME_STEP);
		if (input === "-") control.changeVolume(-VOLUME_STEP);
	});

	const actions = {
		play: control.play,
		pause: control.pause,
		stop: control.stop,
		louder: () => control.changeVolume(VOLUME_STEP),
		quieter: () => control.changeVolume(-VOLUME_STEP),
	};

	return (
		<Box flexDirection="column" marginTop={1}>
			<Text color="cyan" wrap="truncate">
				{describeState(control)}
				{volume !== undefined && ` · volume ${volume}`}
			</Text>
			{error && (
				<Text color="red" wrap="truncate">
					{error}
				</Text>
			)}
			<Menu<keyof typeof actions>
				items={[
					{ value: "play", label: "Play" },
					{ value: "pause", label: "Pause" },
					{ value: "stop", label: "Stop" },
					...(volume === undefined
						? []
						: [
								{
									value: "louder" as const,
									label: "Volume up",
									hint: "or press +",
								},
								{
									value: "quieter" as const,
									label: "Volume down",
									hint: "or press -",
								},
							]),
				]}
				rowsAbove={8}
				onSelect={(action) => actions[action]()}
				onBack={onBack}
			/>
		</Box>
	);
}
