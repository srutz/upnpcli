import { extname } from "node:path";
import { Box, Text } from "ink";
import { printable, type Track } from "../library/scan.js";
import type { UpnpDevice } from "../upnp/description.js";
import { Menu, type MenuItem } from "./Menu.js";
import type { Playback } from "./usePlayer.js";

interface Props {
	track: Track;
	/** Devices that can play music, the favorite first. */
	renderers: UpnpDevice[];
	playback: Playback;
	onBack: () => void;
}

// Devices use their UDN as value, which never looks like this.
const PAUSE = "pause";
const STOP = "stop";

export function TrackDetails({ track, renderers, playback, onBack }: Props) {
	const { player, current } = playback;

	const rows = [
		["Location", track.location],
		["Format", extname(track.path).slice(1).toUpperCase()],
		["File", printable(track.path)],
	] as const;

	const items: MenuItem<string>[] = renderers.map((device) => ({
		value: device.udn,
		label: `Play on ${device.name}`,
	}));
	if (current) {
		items.push(
			{ value: PAUSE, label: current.status === "paused" ? "Resume" : "Pause" },
			{ value: STOP, label: "Stop" },
		);
	}

	return (
		<Box flexDirection="column">
			<Text bold>{track.title}</Text>
			{rows.map(([label, value]) => (
				<Box key={label}>
					<Box width={14} flexShrink={0}>
						<Text dimColor>{label}</Text>
					</Box>
					<Text>{value}</Text>
				</Box>
			))}
			<Box marginTop={1} flexDirection="column">
				{renderers.length === 0 && (
					<Text dimColor>No device found that can play music.</Text>
				)}
				<Menu
					items={items}
					rowsAbove={5}
					onSelect={(value) => {
						if (value === PAUSE) player.togglePause();
						else if (value === STOP) player.stop();
						else {
							const device = renderers.find((d) => d.udn === value);
							if (device) player.play(track, device);
						}
					}}
					onBack={onBack}
				/>
			</Box>
		</Box>
	);
}
