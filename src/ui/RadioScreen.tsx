import { Box, Text } from "ink";
import { useState } from "react";
import { stationMedia } from "../player/media.js";
import type { Station } from "../radio/stations.js";
import type { UpnpDevice } from "../upnp/description.js";
import { MediaDetails } from "./MediaDetails.js";
import { Menu } from "./Menu.js";
import { TextInput } from "./TextInput.js";
import type { Playback } from "./usePlayer.js";
import { useStations } from "./useStations.js";

interface Props {
	saved: Station[];
	renderers: UpnpDevice[];
	playback: Playback;
	onSave: (station: Station) => void;
	onRemove: (station: Station) => void;
	onBack: () => void;
}

/** Without a query: the saved stations, then popular ones. */
export function RadioScreen({
	saved,
	renderers,
	playback,
	onSave,
	onRemove,
	onBack,
}: Props) {
	const [query, setQuery] = useState("");
	const [open, setOpen] = useState<Station>();
	const [lastId, setLastId] = useState<string>();
	const { stations, searching, error } = useStations(query.trim());

	if (open) {
		const isSaved = saved.some(({ id }) => id === open.id);
		return (
			<MediaDetails
				media={stationMedia(open)}
				rows={[
					["Country", open.country || "–"],
					["Genre", open.tags || "–"],
					["Format", open.format],
					["Stream", open.url],
				]}
				renderers={renderers}
				playback={playback}
				action={
					isSaved
						? {
								label: "Remove from my stations",
								onSelect: () => onRemove(open),
							}
						: { label: "Save to my stations", onSelect: () => onSave(open) }
				}
				onBack={() => setOpen(undefined)}
			/>
		);
	}

	const savedIds = new Set(saved.map(({ id }) => id));
	const shown = query.trim()
		? stations
		: [...saved, ...stations.filter(({ id }) => !savedIds.has(id))];

	return (
		<Box flexDirection="column">
			<TextInput
				label="Search:"
				value={query}
				placeholder="station, genre or stream address"
				onChange={setQuery}
			/>
			{error ? (
				<Text color="red" wrap="truncate">
					{error}
				</Text>
			) : (
				<Text dimColor>
					{searching
						? "Searching…"
						: query.trim()
							? `${stations.length} ${stations.length === 1 ? "station" : "stations"}`
							: `${saved.length > 0 ? "★ my stations, then popular" : "Popular"} stations`}
				</Text>
			)}
			<Menu
				items={shown.map((station) => ({
					value: station.id,
					label: `${savedIds.has(station.id) ? "★ " : ""}${station.name}`,
					hint: [station.country, station.format, station.tags]
						.filter(Boolean)
						.join(" · "),
				}))}
				initialValue={lastId}
				typing
				onSelect={(id) => {
					setLastId(id);
					setOpen(shown.find((station) => station.id === id));
				}}
				onBack={onBack}
			/>
		</Box>
	);
}
