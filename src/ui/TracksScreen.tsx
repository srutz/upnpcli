import { extname } from "node:path";
import { Box, Text } from "ink";
import { useMemo, useState } from "react";
import { printable, searchTracks, type Track } from "../library/scan.js";
import { trackMedia } from "../player/media.js";
import type { UpnpDevice } from "../upnp/description.js";
import { trackCount } from "./LibraryScreen.js";
import { MediaDetails } from "./MediaDetails.js";
import { Menu } from "./Menu.js";
import { TextInput } from "./TextInput.js";
import { TrackLength } from "./TrackLength.js";
import type { Playback } from "./usePlayer.js";

interface Props {
	tracks: Track[];
	scanning: boolean;
	renderers: UpnpDevice[];
	playback: Playback;
	onBack: () => void;
}

export function TracksScreen({
	tracks,
	scanning,
	renderers,
	playback,
	onBack,
}: Props) {
	const [query, setQuery] = useState("");
	const [openPath, setOpenPath] = useState<string>();
	const [lastPath, setLastPath] = useState<string>();

	const items = useMemo(
		() =>
			searchTracks(tracks, query).map((track) => ({
				value: track.path,
				label: track.title,
				hint: track.location,
			})),
		[tracks, query],
	);

	const open = tracks.find((track) => track.path === openPath);
	if (open) {
		return (
			<MediaDetails
				media={trackMedia(open)}
				rows={[
					["Location", open.location],
					["Format", extname(open.path).slice(1).toUpperCase()],
					["File", printable(open.path)],
				]}
				renderers={renderers}
				playback={playback}
				onBack={() => setOpenPath(undefined)}
			/>
		);
	}

	return (
		<Box flexDirection="column">
			<TextInput
				label="Search:"
				value={query}
				placeholder="artist, album or title"
				onChange={setQuery}
			/>
			<Text dimColor>
				{trackCount(items.length)}
				{scanning ? " · still scanning…" : ""}
			</Text>
			<Menu
				items={items}
				initialValue={lastPath}
				typing
				detail={(path) => <TrackLength path={path} />}
				onSelect={(path) => {
					setLastPath(path);
					setOpenPath(path);
				}}
				onBack={onBack}
			/>
		</Box>
	);
}
