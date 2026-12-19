import { type ChildProcess, spawn } from "node:child_process";
import type { AudioSource } from "./media.js";
import type { NowPlaying } from "./player.js";

const SAMPLE_RATE = 44_100;
/** Samples per analysis, a power of two: about a tenth of a second. */
const WINDOW = 4096;
/** How much audio is kept. Devices buffer radio, so they play what we sent a while ago. */
const KEPT_SAMPLES = 60 * SAMPLE_RATE;
/** Files are decoded only this far ahead of the playback. */
const AHEAD_SAMPLES = 10 * SAMPLE_RATE;
/** Decoding a file further behind than this starts over at the right place. */
const BEHIND_SAMPLES = 5 * SAMPLE_RATE;

const LOWEST_HZ = 50;
const HIGHEST_HZ = 16_000;
/** Quieter than this shows nothing. */
const FLOOR_DB = -60;
/** Music has less energy in high tones; raise them so that they are visible. */
const TILT_DB_PER_OCTAVE = 3;
/** How fast bars drop, in full heights per second. */
const FALL_PER_SECOND = 1.8;

/**
 * Tells how loud the tones are that a device is playing right now. The device
 * doesn't share its sound, so this decodes the same audio with ffmpeg and
 * follows the position of the device.
 */
export class Spectrum {
	readonly #source: AudioSource;
	readonly #samples = new Int16Array(KEPT_SAMPLES);
	/** The range of samples available, counted from the start of the audio. */
	#start = 0;
	#end = 0;
	#decoder: ChildProcess | undefined;
	#decoding = false;
	#error: string | undefined;

	#playing = false;
	/** The position was this at that time, and advances by itself. */
	#anchor = { position: 0, time: 0 };
	#reported: number | undefined;

	#levels: number[] = [];
	#levelsTime = 0;

	constructor(source: AudioSource) {
		this.#source = source;
		if (source.type === "stream") {
			source.tap.on("start", this.#onStreamStart);
			source.tap.on("data", this.#onStreamData);
		}
	}

	get error(): string | undefined {
		return this.#error;
	}

	close(): void {
		if (this.#source.type === "stream") {
			this.#source.tap.off("start", this.#onStreamStart);
			this.#source.tap.off("data", this.#onStreamData);
		}
		this.#stopDecoder();
	}

	/** Call this whenever the playback changes. */
	follow({ status, position }: NowPlaying): void {
		const time = performance.now();
		const expected = this.#position(time);
		this.#playing = status === "playing";
		this.#anchor = { position: status === "starting" ? 0 : expected, time };

		// Some devices always report the same position for radio.
		if (position === undefined || position === this.#reported) return;
		this.#reported = position;
		// Devices report whole seconds, up to a second ago: small differences are normal.
		const difference = expected - position;
		if (difference < -0.2 || difference > 2) this.#anchor.position = position;
	}

	/** One level from 0 to 1 for each of `count` bands, from low to high tones. */
	levels(count: number): number[] {
		const time = performance.now();
		const fall = ((time - this.#levelsTime) / 1000) * FALL_PER_SECOND;
		this.#levelsTime = time;
		const window = this.#playing ? this.#windowAt(this.#position(time)) : null;
		const next = window ? analyze(window, count) : [];
		this.#levels = Array.from({ length: count }, (_, band) =>
			Math.max(next[band] ?? 0, (this.#levels[band] ?? 0) - fall, 0),
		);
		return this.#levels;
	}

	/** In seconds. */
	#position(time: number): number {
		const { position, time: since } = this.#anchor;
		return position + (this.#playing ? (time - since) / 1000 : 0);
	}

	/** The samples heard at a position, or null if they are not decoded yet. */
	#windowAt(position: number): Float64Array | null {
		let from = Math.floor(position * SAMPLE_RATE);
		if (this.#source.type === "file") {
			const behind = this.#decoding && from > this.#end + BEHIND_SAMPLES;
			if (!this.#decoder || from < this.#start || behind) {
				this.#decodeFile(this.#source.path, position);
			} else if (this.#end - from < AHEAD_SAMPLES) {
				this.#decoder.stdout?.resume();
			}
		} else {
			// The delay of the device is not always known: show what we have.
			from = Math.max(this.#start, Math.min(from, this.#end - WINDOW));
		}
		if (from < this.#start || from + WINDOW > this.#end) return null;

		const window = new Float64Array(WINDOW);
		for (let i = 0; i < WINDOW; i++) {
			window[i] = (this.#samples[(from + i) % KEPT_SAMPLES] ?? 0) / 32_768;
		}
		return window;
	}

	#decodeFile(path: string, position: number): void {
		this.#startDecoder(position, [
			"-protocol_whitelist",
			"file",
			"-ss",
			position.toFixed(3),
			"-i",
			path,
		]);
	}

	/** `elapsed` is above 0 if the stream was already running. */
	#onStreamStart = (elapsed = 0): void => {
		this.#startDecoder(elapsed, [
			// A station must not be able to make ffmpeg open files or addresses.
			"-protocol_whitelist",
			"pipe",
			// Don't wait for seconds of audio to recognize the format.
			"-probesize",
			"65536",
			"-analyzeduration",
			"1000000",
			"-i",
			"pipe:0",
		]);
	};

	#onStreamData = (chunk: Uint8Array, elapsed: number): void => {
		if (!this.#decoder) this.#onStreamStart(elapsed);
		const input = this.#decoder?.stdin;
		if (this.#decoding && input?.writable) input.write(chunk);
	};

	#startDecoder(position: number, input: string[]): void {
		this.#stopDecoder();
		this.#start = this.#end = Math.floor(position * SAMPLE_RATE);
		this.#error = undefined;

		const decoder = spawn(
			"ffmpeg",
			[
				...["-v", "quiet", ...input, "-vn", "-ac", "1"],
				...["-ar", String(SAMPLE_RATE), "-f", "s16le", "pipe:1"],
			],
			{ stdio: ["pipe", "pipe", "ignore"], windowsHide: true },
		);
		this.#decoder = decoder;
		this.#decoding = true;

		let rest: Buffer = Buffer.alloc(0);
		decoder.stdout.on("data", (chunk: Buffer) => {
			if (this.#decoder !== decoder) return;
			// A chunk can end in the middle of a sample.
			const bytes = rest.length > 0 ? Buffer.concat([rest, chunk]) : chunk;
			const even = bytes.length - (bytes.length % 2);
			for (let i = 0; i < even; i += 2) {
				this.#samples[this.#end++ % KEPT_SAMPLES] = bytes.readInt16LE(i);
			}
			rest = bytes.subarray(even);
			this.#start = Math.max(this.#start, this.#end - KEPT_SAMPLES);

			const now = this.#position(performance.now()) * SAMPLE_RATE;
			if (this.#source.type === "file" && this.#end - now > AHEAD_SAMPLES) {
				decoder.stdout.pause();
			}
		});
		// Writing fails when ffmpeg quits, which is handled below.
		decoder.stdin.on("error", () => {});
		if (this.#source.type === "file") decoder.stdin.end();

		decoder.on("error", (error: NodeJS.ErrnoException) => {
			if (this.#decoder !== decoder) return;
			this.#decoding = false;
			this.#error =
				error.code === "ENOENT"
					? "The equalizer needs ffmpeg: install it and make sure it is in the PATH"
					: `The equalizer can't run ffmpeg: ${error.message}`;
		});
		decoder.on("close", (code) => {
			if (this.#decoder !== decoder) return;
			this.#decoding = false;
			if (code && this.#start === this.#end) {
				this.#error ??= "The equalizer can't read this audio format";
			}
		});
	}

	#stopDecoder(): void {
		const decoder = this.#decoder;
		this.#decoder = undefined;
		this.#decoding = false;
		decoder?.kill("SIGKILL");
	}
}

/** Measures `count` bands whose widths are equal to the ear (logarithmic). */
function analyze(samples: Float64Array, count: number): number[] {
	const real = samples.map(
		// Hann window: without it, the cut edges would sound like extra tones.
		(sample, i) => sample * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WINDOW)),
	);
	const imaginary = new Float64Array(WINDOW);
	transform(real, imaginary);

	const ratio = HIGHEST_HZ / LOWEST_HZ;
	const binAt = (band: number) =>
		Math.round((LOWEST_HZ * ratio ** (band / count) * WINDOW) / SAMPLE_RATE);

	return Array.from({ length: count }, (_, band) => {
		const first = binAt(band);
		const last = Math.max(first + 1, binAt(band + 1));
		let peak = 0;
		for (let bin = first; bin < last; bin++) {
			peak = Math.max(peak, Math.hypot(real[bin] ?? 0, imaginary[bin] ?? 0));
		}
		// A full-scale tone has a magnitude of WINDOW / 4 here.
		const db = 20 * Math.log10(peak / (WINDOW / 4) + 1e-9);
		const octaves = (band / count) * Math.log2(ratio);
		const level = 1 - (db + octaves * TILT_DB_PER_OCTAVE) / FLOOR_DB;
		return Math.max(0, Math.min(1, level));
	});
}

/** Fast Fourier transform, in place; the length must be a power of two. */
function transform(real: Float64Array, imaginary: Float64Array): void {
	const at = (values: Float64Array, i: number) => values[i] as number;
	const size = real.length;
	for (let i = 1, j = 0; i < size; i++) {
		let bit = size >> 1;
		for (; j & bit; bit >>= 1) j ^= bit;
		j ^= bit;
		if (i < j) {
			[real[i], real[j]] = [at(real, j), at(real, i)];
			[imaginary[i], imaginary[j]] = [at(imaginary, j), at(imaginary, i)];
		}
	}
	for (let length = 2; length <= size; length *= 2) {
		const half = length / 2;
		for (let k = 0; k < half; k++) {
			const angle = (-2 * Math.PI * k) / length;
			const cos = Math.cos(angle);
			const sin = Math.sin(angle);
			for (let a = k; a < size; a += length) {
				const b = a + half;
				const re = at(real, b) * cos - at(imaginary, b) * sin;
				const im = at(real, b) * sin + at(imaginary, b) * cos;
				real[b] = at(real, a) - re;
				imaginary[b] = at(imaginary, a) - im;
				real[a] = at(real, a) + re;
				imaginary[a] = at(imaginary, a) + im;
			}
		}
	}
}
