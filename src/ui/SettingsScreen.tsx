import { Box, Text } from "ink";
import { useState } from "react";
import type { Favorite, FavoriteKey, Settings } from "../settings.js";
import {
	describeKind,
	isRenderer,
	isServer,
	type UpnpDevice,
} from "../upnp/description.js";
import { Menu, type MenuItem } from "./Menu.js";

const FAVORITES: {
	key: FavoriteKey;
	label: string;
	accepts: (device: UpnpDevice) => boolean;
}[] = [
	{ key: "movies", label: "Play movies on", accepts: isRenderer },
	{ key: "music", label: "Play music on", accepts: isRenderer },
	{ key: "photos", label: "Show photos on", accepts: isRenderer },
	{ key: "library", label: "Media server", accepts: isServer },
];

const NONE = "none";
const EQUALIZER = "equalizer";
const LOUDNESS = "loudness";
const PLAYER_POSITION = "playerPosition";

interface Props {
	settings: Settings;
	devices: UpnpDevice[];
	scanning: boolean;
	onChange: (key: FavoriteKey, favorite: Favorite | undefined) => void;
	onEqualizer: (shown: boolean) => void;
	/** Switches to the next level. */
	onLoudness: () => void;
	onPlayerPosition: (position: Settings["playerPosition"]) => void;
	onBack: () => void;
}

export function SettingsScreen({
	settings,
	devices,
	scanning,
	onChange,
	onEqualizer,
	onLoudness,
	onPlayerPosition,
	onBack,
}: Props) {
	const [editingKey, setEditingKey] = useState<FavoriteKey>();
	const [lastKey, setLastKey] = useState<FavoriteKey>();
	const editing = FAVORITES.find((f) => f.key === editingKey);

	if (!editing) {
		return (
			<Menu<
				| FavoriteKey
				| typeof EQUALIZER
				| typeof LOUDNESS
				| typeof PLAYER_POSITION
			>
				key="favorites"
				items={[
					...FAVORITES.map(({ key, label }) => {
						const favorite = settings.favorites[key];
						const device = devices.find((d) => d.udn === favorite?.udn);
						const offline = favorite && !device && !scanning;
						return {
							value: key,
							label,
							hint: favorite
								? `${device?.name ?? favorite.name}${offline ? " (offline)" : ""}`
								: "not set",
						};
					}),
					{
						value: PLAYER_POSITION,
						label: "Player position",
						hint: settings.playerPosition,
					},
					{
						value: EQUALIZER,
						label: "Show equalizer",
						hint: settings.equalizer ? "on" : "off (needs ffmpeg)",
					},
					{
						value: LOUDNESS,
						label: "Loudness",
						hint:
							settings.loudness > 0
								? `level ${settings.loudness}`
								: "normal (levels need ffmpeg)",
					},
				]}
				initialValue={lastKey}
				onSelect={(key) => {
					if (key === EQUALIZER) {
						onEqualizer(!settings.equalizer);
						return;
					}
					if (key === LOUDNESS) {
						onLoudness();
						return;
					}
					if (key === PLAYER_POSITION) {
						onPlayerPosition(
							settings.playerPosition === "top" ? "bottom" : "top",
						);
						return;
					}
					setLastKey(key);
					setEditingKey(key);
				}}
				onBack={onBack}
			/>
		);
	}

	const current = settings.favorites[editing.key];
	const candidates = devices.filter(editing.accepts);
	const items: MenuItem<string>[] = candidates.map((device) => ({
		value: device.udn,
		label: device.name,
		hint: describeKind(device),
	}));
	if (current && !candidates.some((d) => d.udn === current.udn)) {
		items.push({
			value: current.udn,
			label: current.name,
			hint: scanning ? "" : "offline",
		});
	}
	items.push({ value: NONE, label: "None" });

	return (
		<Box flexDirection="column">
			<Text bold>{editing.label}</Text>
			{candidates.length === 0 && (
				<Text dimColor>
					{scanning ? "Looking for devices…" : "No suitable devices found."}
				</Text>
			)}
			<Menu
				key={editing.key}
				items={items}
				initialValue={current?.udn ?? NONE}
				onSelect={(value) => {
					const item = items.find((i) => i.value === value);
					onChange(
						editing.key,
						value === NONE || !item
							? undefined
							: { udn: value, name: item.label },
					);
					setEditingKey(undefined);
				}}
				onBack={() => setEditingKey(undefined)}
			/>
		</Box>
	);
}
