import { Text } from "ink";
import { useEffect, useState } from "react";
import { knownDuration, requestDuration } from "../player/duration.js";
import { formatTime } from "./format.js";

/** Reads the length once shown; stays empty if it is unknown. */
export function TrackLength({ path }: { path: string }) {
	const [duration, setDuration] = useState(() => knownDuration(path));

	useEffect(() => requestDuration(path, setDuration), [path]);

	return <Text dimColor>{duration ? formatTime(duration) : ""}</Text>;
}
