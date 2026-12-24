import { Box, Text, useAnimation, useApp, useInput, useWindowSize } from "ink";
import { useEffect, useState } from "react";
import { contains } from "../library/folders.js";
import { MAX_LOUDNESS } from "../player/loudness.js";
import type { NowPlaying } from "../player/player.js";
import {
	type Favorite,
	type FavoriteKey,
	loadSettings,
	type Settings,
	saveSettings,
	settingsPath,
} from "../settings.js";
import { isRenderer } from "../upnp/description.js";
import { AddFolderScreen } from "./AddFolderScreen.js";
import { DevicesScreen } from "./DevicesScreen.js";
import { equalizerRows } from "./Equalizer.js";
import { FindFoldersScreen } from "./FindFoldersScreen.js";
import { LibraryScreen, trackCount } from "./LibraryScreen.js";
import { Menu } from "./Menu.js";
import {
	CONTROLS_ROWS,
	PlayerControls,
	SEEK_SECONDS,
} from "./PlayerControls.js";
import { RadioScreen } from "./RadioScreen.js";
import { SettingsScreen } from "./SettingsScreen.js";
import { ScreenContext } from "./screen.js";
import { TracksScreen } from "./TracksScreen.js";
import { type Devices, useDevices } from "./useDevices.js";
import { useLibrary } from "./useLibrary.js";
import { usePlayer } from "./usePlayer.js";

type Screen =
	| "main"
	| "devices"
	| "library"
	| "addFolder"
	| "findFolders"
	| "tracks"
	| "radio"
	| "settings";
type MainAction =
	"devices" | "library" | "radio" | "rescan" | "settings" | "quit";

const TITLES: Record<Screen, string> = {
	main: "Main menu",
	devices: "Devices",
	library: "Media library",
	addFolder: "Media library › Add folder",
	findFolders: "Media library › Find music folders",
	tracks: "Media library › Search",
	radio: "Internet radio",
	settings: "Settings",
};

const KEYS: Record<Screen, string> = {
	main: "↑↓ move · enter select · r rescan · q quit",
	devices: "↑↓ move · enter select · esc back · r rescan · q quit",
	library: "↑↓ pgup/pgdn · enter select · esc back · r rescan folders · q quit",
	addFolder: "tab complete · enter add · ctrl+u clear · esc back",
	findFolders: "↑↓ move · enter add/remove · esc back · q quit",
	tracks:
		"type to search · ↑↓ pgup/pgdn · enter open · ctrl+u clear · esc back",
	radio: "type to search · ↑↓ pgup/pgdn · enter open · ctrl+u clear · esc back",
	settings: "↑↓ move · enter select · esc back · r rescan · q quit",
};

/** Rows used by the header, footer and status lines around a screen. */
const CHROME_ROWS = 9;

const message = (error: unknown) =>
	error instanceof Error ? error.message : String(error);

function initialSettings(): { settings: Settings; problem?: string } {
	try {
		return { settings: loadSettings() };
	} catch (error) {
		return {
			settings: {
				favorites: {},
				musicFolders: [],
				stations: [],
				equalizer: false,
				loudness: 0,
				playerPosition: "top",
			},
			problem: `Ignoring ${settingsPath} (changing a setting overwrites it): ${message(error)}`,
		};
	}
}

export function App() {
	const { exit } = useApp();
	const { rows } = useWindowSize();
	const network = useDevices();
	const [screen, setScreen] = useState<Screen>("main");
	const [lastAction, setLastAction] = useState<MainAction>("devices");
	const [{ settings, problem }, setSettingsState] = useState(initialSettings);

	const library = useLibrary(settings.musicFolders);
	const playback = usePlayer();
	const { current, player } = playback;
	const [controlsFocused, setControlsFocused] = useState(false);
	const [last, setLast] = useState<NowPlaying>();

	useEffect(() => {
		if (current) setLast(current);
	}, [current]);

	useEffect(() => {
		player.setLoudness(settings.loudness);
	}, [player, settings.loudness]);

	const favoriteUdn = settings.favorites.music?.udn;
	const renderers = network.devices
		.filter(isRenderer)
		.sort(
			(a, b) => Number(b.udn === favoriteUdn) - Number(a.udn === favoriteUdn),
		);

	// While we play nothing, the controls stay on the device used last.
	const idleDevice =
		renderers.find(({ udn }) => udn === last?.device.udn) ??
		renderers.find(({ udn }) => udn === favoriteUdn);

	const shownEqualizerRows =
		settings.equalizer && current ? equalizerRows(rows, controlsFocused) : 0;

	// Where text is typed, letters are not shortcuts.
	const typing =
		screen === "addFolder" || screen === "tracks" || screen === "radio";
	useInput(
		(input) => {
			if (input === "q") exit();
			if (input === "b") nextLoudness();
			if (input === "r") {
				if (screen === "library") library.rescan();
				else network.rescan();
			}
		},
		{ isActive: !typing || controlsFocused },
	);
	useInput(
		(input, key) => {
			if (key.ctrl) return;
			if (input === "p") player.togglePause();
			if (input === "s") player.stop();
		},
		{ isActive: !typing && !controlsFocused },
	);
	useInput(
		(_input, key) => {
			if (key.tab) setControlsFocused(true);
		},
		// When adding a folder, tab completes the path.
		{ isActive: screen !== "addFolder" && !controlsFocused },
	);

	// Live streams can't be rewound. Otherwise ← no longer means back.
	const seeking = current !== undefined && !current.media.live;
	useInput(
		(_input, key) => {
			if (key.leftArrow) player.seekBy(-SEEK_SECONDS);
			if (key.rightArrow) player.seekBy(SEEK_SECONDS);
		},
		{ isActive: seeking && !controlsFocused },
	);

	const controlsHint = [
		screen !== "addFolder" && "tab controls",
		(current || idleDevice) && "ctrl+p/n volume",
		seeking && `←→ skip ${SEEK_SECONDS}s`,
		!typing && current && "p pause/resume · s stop · b loudness",
	]
		.filter(Boolean)
		.join(" · ");

	const toMain = () => setScreen("main");
	const toLibrary = () => setScreen("library");

	const changeSettings = (change: Partial<Settings>) => {
		const next: Settings = { ...settings, ...change };
		try {
			saveSettings(next);
			setSettingsState({ settings: next });
		} catch (error) {
			setSettingsState({
				settings: next,
				problem: `Could not save settings: ${message(error)}`,
			});
		}
	};

	const nextLoudness = () =>
		changeSettings({
			loudness: (settings.loudness + 1) % (MAX_LOUDNESS + 1),
		});

	const setFavorite = (key: FavoriteKey, favorite: Favorite | undefined) =>
		changeSettings({ favorites: { ...settings.favorites, [key]: favorite } });

	const addFolder = (path: string) =>
		changeSettings({
			// Folders inside the new one are covered by it.
			musicFolders: [
				...settings.musicFolders.filter((folder) => !contains(path, folder)),
				path,
			],
		});

	const removeFolder = (path: string) =>
		changeSettings({
			musicFolders: settings.musicFolders.filter((folder) => folder !== path),
		});

	const onMainAction = (action: MainAction) => {
		setLastAction(action);
		if (action === "quit") exit();
		else if (action === "rescan") network.rescan();
		else setScreen(action);
	};

	const controls = (
		<PlayerControls
			current={current}
			last={last}
			idleDevice={idleDevice}
			player={player}
			equalizerRows={shownEqualizerRows}
			loudness={settings.loudness}
			focused={controlsFocused}
			hint={controlsHint}
			onLeave={() => setControlsFocused(false)}
		/>
	);

	return (
		<Box flexDirection="column" paddingX={1}>
			{settings.playerPosition === "top" && controls}
			<Box marginBottom={1}>
				<Text bold color="cyan">
					upnpcli
				</Text>
				<Text dimColor> › {TITLES[screen]}</Text>
			</Box>

			<ScreenContext
				value={{
					focused: !controlsFocused,
					seeking,
					reservedRows: CHROME_ROWS + CONTROLS_ROWS + shownEqualizerRows,
					focusControls: () => setControlsFocused(true),
				}}
			>
				{screen === "main" && (
					<Menu<MainAction>
						items={[
							{
								value: "devices",
								label: "Devices",
								hint: `${network.devices.length} found`,
							},
							{
								value: "library",
								label: "Media library",
								hint:
									settings.musicFolders.length === 0
										? "add folders with your music"
										: trackCount(library.tracks.length) +
											(library.scanning ? ", scanning…" : ""),
							},
							{
								value: "radio",
								label: "Internet radio",
								hint:
									settings.stations.length === 0
										? "stations from around the world"
										: `${settings.stations.length} saved`,
							},
							{ value: "rescan", label: "Rescan network" },
							{
								value: "settings",
								label: "Settings",
								hint: "favorite devices, player position, equalizer, loudness",
							},
							{ value: "quit", label: "Quit" },
						]}
						initialValue={lastAction}
						onSelect={onMainAction}
					/>
				)}
				{screen === "devices" && (
					<DevicesScreen
						devices={network.devices}
						scanning={network.scanning}
						onBack={toMain}
					/>
				)}
				{screen === "library" && (
					<LibraryScreen
						paths={settings.musicFolders}
						library={library}
						onSearch={() => setScreen("tracks")}
						onAdd={() => setScreen("addFolder")}
						onFind={() => setScreen("findFolders")}
						onRemove={removeFolder}
						onBack={toMain}
					/>
				)}
				{screen === "addFolder" && (
					<AddFolderScreen
						paths={settings.musicFolders}
						onAdd={(path) => {
							addFolder(path);
							toLibrary();
						}}
						onBack={toLibrary}
					/>
				)}
				{screen === "findFolders" && (
					<FindFoldersScreen
						paths={settings.musicFolders}
						onAdd={addFolder}
						onRemove={removeFolder}
						onBack={toLibrary}
					/>
				)}
				{screen === "tracks" && (
					<TracksScreen
						tracks={library.tracks}
						scanning={library.scanning}
						renderers={renderers}
						playback={playback}
						onBack={toLibrary}
					/>
				)}
				{screen === "radio" && (
					<RadioScreen
						saved={settings.stations}
						renderers={renderers}
						playback={playback}
						onSave={(station) =>
							changeSettings({ stations: [...settings.stations, station] })
						}
						onRemove={(station) =>
							changeSettings({
								stations: settings.stations.filter(
									({ id }) => id !== station.id,
								),
							})
						}
						onBack={toMain}
					/>
				)}
				{screen === "settings" && (
					<SettingsScreen
						settings={settings}
						devices={network.devices}
						scanning={network.scanning}
						onChange={setFavorite}
						onEqualizer={(equalizer) => changeSettings({ equalizer })}
						onLoudness={nextLoudness}
						onPlayerPosition={(playerPosition) =>
							changeSettings({ playerPosition })
						}
						onBack={toMain}
					/>
				)}
			</ScreenContext>

			<Box marginTop={1} flexDirection="column">
				{settings.playerPosition === "bottom" && controls}
				{playback.error && <Text color="red">Playback: {playback.error}</Text>}
				<ScanStatus {...network} />
				{problem && <Text color="yellow">{problem}</Text>}
				<Text dimColor>
					{controlsFocused ? "r rescan · q quit" : KEYS[screen]}
				</Text>
			</Box>
		</Box>
	);
}

const SPINNER = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏";

function ScanStatus({ scanning, devices, failed, error }: Devices) {
	const { frame } = useAnimation({ interval: 80, isActive: scanning });

	if (scanning) {
		return (
			<Text color="yellow">
				{SPINNER[frame % SPINNER.length]} Scanning network…
			</Text>
		);
	}
	if (error) return <Text color="red">Scan failed: {error}</Text>;
	return (
		<Text color="green">
			{devices.length} {devices.length === 1 ? "device" : "devices"} on the
			network
			{failed > 0 && (
				<Text dimColor> ({failed} more without a readable description)</Text>
			)}
		</Text>
	);
}
