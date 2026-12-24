import { execFile, spawn } from "node:child_process";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";

const run = promisify(execFile);

const SAMPLE_RATE = 44_100;
/** 16-bit stereo. */
const FRAME_BYTES = 4;
const HEADER_BYTES = 44;
/** The length of some files is an estimate; fill up to this much with silence. */
const MAX_MISSING_BYTES = 10 * SAMPLE_RATE * FRAME_BYTES;

/** Boosts in dB for each level; 0 is the original sound. */
const LEVELS = [
	{ bass: 0, treble: 0 },
	{ bass: 5, treble: 2 },
	{ bass: 9, treble: 3 },
	{ bass: 13, treble: 4 },
];
export const MAX_LOUDNESS = LEVELS.length - 1;

function output(loudness: number): string[] {
	const { bass, treble } = LEVELS[loudness] ?? { bass: 0, treble: 0 };
	const filter = [
		"aformat=sample_fmts=fltp",
		// Turned down first and limited last, so that the boost doesn't distort.
		`volume=-${bass / 2}dB`,
		`bass=g=${bass}:f=100`,
		`treble=g=${treble}:f=8000`,
		"alimiter=limit=0.95:level=false",
	].join(",");
	return [
		...["-map", "0:a:0", "-af", filter],
		...["-ar", String(SAMPLE_RATE), "-ac", "2"],
	];
}

function explain(error: unknown): Error {
	return (error as NodeJS.ErrnoException).code === "ENOENT"
		? new Error(
				"Loudness needs ffmpeg: install it and make sure it is in the PATH",
			)
		: new Error("Loudness can't read this audio format");
}

/** Fails if ffmpeg is not installed. */
export async function checkFfmpeg(): Promise<void> {
	await run("ffmpeg", ["-version"]).catch((error) => {
		throw explain(error);
	});
}

/** The size of a track as a boosted WAV file. */
export async function boostedSize(path: string): Promise<number> {
	const { stdout } = await run("ffprobe", [
		...["-v", "quiet", "-protocol_whitelist", "file"],
		...["-show_entries", "format=duration", "-of", "csv=p=0", path],
	]).catch((error) => {
		throw explain(error);
	});
	const duration = Number.parseFloat(stdout);
	if (!(duration > 0)) throw explain(undefined);
	return HEADER_BYTES + Math.round(duration * SAMPLE_RATE) * FRAME_BYTES;
}

function wavHeader(size: number): Buffer {
	// Sizes have 32 bits: enough for 6 hours.
	const limit = (value: number) => Math.min(value, 0xffffffff);
	const header = Buffer.alloc(HEADER_BYTES);
	header.write("RIFF", 0);
	header.writeUInt32LE(limit(size - 8), 4);
	header.write("WAVEfmt ", 8);
	header.writeUInt32LE(16, 16);
	header.writeUInt16LE(1, 20); // PCM
	header.writeUInt16LE(2, 22); // Channels
	header.writeUInt32LE(SAMPLE_RATE, 24);
	header.writeUInt32LE(SAMPLE_RATE * FRAME_BYTES, 28);
	header.writeUInt16LE(FRAME_BYTES, 32);
	header.writeUInt16LE(16, 34); // Bits per sample
	header.write("data", 36);
	header.writeUInt32LE(limit(size - HEADER_BYTES), 40);
	return header;
}

/** Bytes `start` to `end` (inclusive) of a track as a boosted WAV file. */
export async function* boostedTrack(
	path: string,
	loudness: number,
	size: number,
	start: number,
	end: number,
): AsyncGenerator<Buffer> {
	if (start < HEADER_BYTES) yield wavHeader(size).subarray(start, end + 1);
	const from = Math.max(0, start - HEADER_BYTES);
	let missing = end + 1 - HEADER_BYTES - from;
	if (missing <= 0) return;

	let skip = from % FRAME_BYTES;
	const seconds = Math.floor(from / FRAME_BYTES) / SAMPLE_RATE;
	const ffmpeg = spawn(
		"ffmpeg",
		[
			...["-v", "quiet", "-protocol_whitelist", "file"],
			...["-ss", seconds.toFixed(6), "-i", path],
			...[...output(loudness), "-f", "s16le", "pipe:1"],
		],
		{ stdio: ["ignore", "pipe", "ignore"], windowsHide: true },
	);
	// Without ffmpeg the output just ends, which is handled below.
	ffmpeg.on("error", () => {});
	try {
		for await (const chunk of ffmpeg.stdout as AsyncIterable<Buffer>) {
			const bytes = chunk.subarray(skip, skip + missing);
			skip = Math.max(0, skip - chunk.length);
			missing -= bytes.length;
			if (bytes.length > 0) yield bytes;
			if (missing === 0) return;
		}
		if (missing > MAX_MISSING_BYTES) throw new Error("the audio is incomplete");
		yield Buffer.alloc(missing);
	} finally {
		ffmpeg.kill("SIGKILL");
	}
}

/** Boosts an endless stream; the result is MP3. */
export async function* boostedStream(
	input: AsyncIterable<Uint8Array>,
	loudness: number,
): AsyncGenerator<Buffer> {
	const ffmpeg = spawn(
		"ffmpeg",
		[
			// A station must not be able to make ffmpeg open files or addresses.
			...["-v", "quiet", "-protocol_whitelist", "pipe"],
			...["-probesize", "65536", "-analyzeduration", "1000000"],
			...["-i", "pipe:0", ...output(loudness)],
			...["-c:a", "libmp3lame", "-b:a", "320k"],
			...["-flush_packets", "1", "-f", "mp3", "pipe:1"],
		],
		{ stdio: ["pipe", "pipe", "ignore"], windowsHide: true },
	);
	ffmpeg.on("error", () => {});
	// Fails when either side hangs up; the output ends then, too.
	pipeline(input, ffmpeg.stdin).catch(() => ffmpeg.kill("SIGKILL"));
	try {
		yield* ffmpeg.stdout as AsyncIterable<Buffer>;
	} finally {
		ffmpeg.kill("SIGKILL");
	}
}
