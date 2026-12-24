import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { z } from "zod";
import { MAX_LOUDNESS } from "./player/loudness.js";
import { stationSchema } from "./radio/stations.js";

const favoriteSchema = z.object({
	udn: z.string(),
	/** Kept so the favorite can be shown while the device is offline. */
	name: z.string(),
});

const settingsSchema = z.object({
	favorites: z
		.object({
			movies: favoriteSchema.optional(),
			music: favoriteSchema.optional(),
			photos: favoriteSchema.optional(),
			library: favoriteSchema.optional(),
		})
		.default({}),
	/** Absolute paths of the local folders in the media library. */
	musicFolders: z.array(z.string()).default([]),
	/** Saved radio stations. */
	stations: z.array(stationSchema).default([]),
	/** Whether to show moving bars while playing. Needs ffmpeg. */
	equalizer: z.boolean().default(false),
	/** 0 is the original sound, higher levels have more bass. Needs ffmpeg. */
	loudness: z.int().min(0).max(MAX_LOUDNESS).default(0),
	/** Where on the screen the player controls are. */
	playerPosition: z.enum(["top", "bottom"]).default("top"),
});

export type Settings = z.infer<typeof settingsSchema>;
export type Favorite = z.infer<typeof favoriteSchema>;
export type FavoriteKey = keyof Settings["favorites"];

/** `%APPDATA%` on Windows, `~/.config` on Linux and macOS. */
function configHome(): string {
	if (process.env.XDG_CONFIG_HOME) return process.env.XDG_CONFIG_HOME;
	if (process.platform === "win32") {
		return process.env.APPDATA || join(homedir(), "AppData", "Roaming");
	}
	return join(homedir(), ".config");
}

export const settingsPath = join(configHome(), "upnpcli", "settings.json");

/** Returns defaults if there is no settings file; throws if it is unreadable or invalid. */
export function loadSettings(): Settings {
	let raw: string;
	try {
		raw = readFileSync(settingsPath, "utf8");
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") {
			return settingsSchema.parse({});
		}
		throw error;
	}
	return settingsSchema.parse(JSON.parse(raw));
}

export function saveSettings(settings: Settings): void {
	mkdirSync(dirname(settingsPath), { recursive: true });
	// Write then rename, so a crash can't leave a half-written file.
	const temporary = `${settingsPath}.tmp`;
	writeFileSync(temporary, `${JSON.stringify(settings, null, "\t")}\n`);
	renameSync(temporary, settingsPath);
}
