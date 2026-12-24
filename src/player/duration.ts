import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

/** Seconds, or undefined if the file doesn't tell. Fails without ffprobe. */
export async function probeDuration(path: string): Promise<number | undefined> {
	const { stdout } = await run(
		"ffprobe",
		[
			...["-v", "quiet", "-protocol_whitelist", "file"],
			...["-show_entries", "format=duration", "-of", "csv=p=0", path],
		],
		{ windowsHide: true },
	);
	const duration = Number.parseFloat(stdout);
	return duration > 0 ? duration : undefined;
}

const MAX_RUNNING = 4;
const known = new Map<string, number | undefined>();
const waiting = new Set<() => void>();
let running = 0;

export const knownDuration = (path: string) => known.get(path);

/** Probes a few files at a time. Returns a function that cancels waiting. */
export function requestDuration(
	path: string,
	onDuration: (duration: number | undefined) => void,
): () => void {
	let cancelled = false;
	const start = async () => {
		running++;
		// Failures are kept too, so they aren't retried on every scroll.
		if (!known.has(path)) {
			known.set(path, await probeDuration(path).catch(() => undefined));
		}
		running--;
		if (!cancelled) onDuration(known.get(path));
		const [next] = waiting;
		if (next) {
			waiting.delete(next);
			next();
		}
	};
	if (running < MAX_RUNNING) void start();
	else waiting.add(start);
	return () => {
		cancelled = true;
		waiting.delete(start);
	};
}
