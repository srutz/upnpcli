/** 205 -> "3:25", 3725 -> "1:02:05" */
export function formatTime(seconds: number): string {
	const two = (value: number) => String(Math.floor(value)).padStart(2, "0");
	const hours = Math.floor(seconds / 3600);
	const minutes = (seconds % 3600) / 60;
	return hours > 0
		? `${hours}:${two(minutes)}:${two(seconds % 60)}`
		: `${Math.floor(minutes)}:${two(seconds % 60)}`;
}

/** Small, because some devices have a scale much shorter than 100. */
export const VOLUME_STEP = 2;
