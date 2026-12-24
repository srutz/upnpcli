import { Box, Text } from "ink";
import { useContext } from "react";
import type { Media } from "../player/media.js";
import type { UpnpDevice } from "../upnp/description.js";
import { Menu, type MenuItem } from "./Menu.js";
import { ScreenContext } from "./screen.js";
import type { Playback } from "./usePlayer.js";

interface Props {
	media: Media;
	/** Label and value of what is known about it. */
	rows: [label: string, value: string][];
	/** Devices that can play music, the favorite first. */
	renderers: UpnpDevice[];
	playback: Playback;
	/** One more menu entry. */
	action?: { label: string; onSelect: () => void };
	onBack: () => void;
}

// Devices use their UDN as value, which never looks like this.
const PAUSE = "pause";
const STOP = "stop";
const ACTION = "action";

export function MediaDetails({
	media,
	rows,
	renderers,
	playback,
	action,
	onBack,
}: Props) {
	const { player, current } = playback;
	const { focusControls } = useContext(ScreenContext);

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

	if (action) items.push({ value: ACTION, label: action.label });

	return (
		<Box flexDirection="column">
			<Text bold>{media.title}</Text>
			{rows.map(([label, value]) => (
				<Box key={label}>
					<Box width={14} flexShrink={0}>
						<Text dimColor>{label}</Text>
					</Box>
					<Text wrap="truncate">{value}</Text>
				</Box>
			))}
			<Box marginTop={1} flexDirection="column">
				{renderers.length === 0 && (
					<Text dimColor>No device found that can play music.</Text>
				)}
				<Menu
					items={items}
					rowsAbove={rows.length + 2}
					onSelect={(value) => {
						if (value === PAUSE) player.togglePause();
						else if (value === STOP) player.stop();
						else if (value === ACTION) action?.onSelect();
						else {
							const device = renderers.find((d) => d.udn === value);
							if (device) {
								player.play(media, device);
								focusControls();
							}
						}
					}}
					onBack={onBack}
				/>
			</Box>
		</Box>
	);
}
