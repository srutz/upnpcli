import { randomUUID } from "node:crypto";
import { createSocket } from "node:dgram";
import { EventEmitter, once } from "node:events";
import { open } from "node:fs/promises";
import {
	createServer,
	type IncomingMessage,
	type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { extname } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream } from "node:stream/web";

const CONNECT_TIMEOUT_MS = 10_000;

export interface MediaServer {
	url: string;
	close: () => void;
}

/**
 * Passes on what is sent to the device: "start" for a new connection, then
 * "data" with the bytes and the seconds since the start.
 */
export class StreamTap extends EventEmitter<{
	start: [];
	data: [chunk: Uint8Array, elapsed: number];
}> {
	#latest = 0;

	/** Devices may connect more than once; only the latest connection counts. */
	connect(): (chunk: Uint8Array) => void {
		const connection = ++this.#latest;
		const startedAt = performance.now();
		this.emit("start");
		return (chunk) => {
			if (connection !== this.#latest) return;
			this.emit("data", chunk, (performance.now() - startedAt) / 1000);
		};
	}
}

/** The address of this computer as seen from `host`. Sends nothing. */
async function localAddressFor(host: string): Promise<string> {
	const socket = createSocket("udp4");
	try {
		socket.connect(9, host);
		await once(socket, "connect");
		return socket.address().address;
	} finally {
		socket.close();
	}
}

/**
 * Parses "bytes=0-99", "bytes=100-" and "bytes=-100" into inclusive offsets.
 * Returns undefined to send the whole file, null if the range is outside of it.
 */
function parseRange(
	header: string | undefined,
	size: number,
): { start: number; end: number } | undefined | null {
	const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? "");
	if (!match || (!match[1] && !match[2])) return undefined;
	const start = match[1]
		? Number(match[1])
		: Math.max(0, size - Number(match[2]));
	const end =
		match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
	return start <= end ? { start, end } : null;
}

async function sendFile(
	path: string,
	mimeType: string,
	request: IncomingMessage,
	response: ServerResponse,
): Promise<void> {
	const file = await open(path);
	try {
		const { size } = await file.stat();
		const range = parseRange(request.headers.range, size);
		if (range === null) {
			response.writeHead(416, { "Content-Range": `bytes */${size}` }).end();
			return;
		}
		const { start, end } = range ?? { start: 0, end: size - 1 };
		response.writeHead(range ? 206 : 200, {
			"Content-Type": mimeType,
			"Content-Length": end - start + 1,
			"Accept-Ranges": "bytes",
			...(range && { "Content-Range": `bytes ${start}-${end}/${size}` }),
			// DLNA devices may refuse files without these. OP=01: seeking by bytes.
			"transferMode.dlna.org": "Streaming",
			"contentFeatures.dlna.org":
				"DLNA.ORG_OP=01;DLNA.ORG_CI=0;DLNA.ORG_FLAGS=01700000000000000000000000000000",
		});
		if (request.method === "HEAD" || size === 0) {
			response.end();
			return;
		}
		await pipeline(
			file.createReadStream({ start, end, autoClose: false }),
			response,
		);
	} finally {
		await file.close();
	}
}

/** Connects to a radio station; `signal` ends the stream. */
export async function openStream(
	url: string,
	signal: AbortSignal,
): Promise<Response> {
	const connecting = new AbortController();
	// Only for the connection: the stream itself may take forever.
	const timer = setTimeout(
		() => connecting.abort(new Error("the station does not answer")),
		CONNECT_TIMEOUT_MS,
	);
	try {
		const response = await fetch(url, {
			// Some stations refuse the default one of Node.js.
			headers: { "User-Agent": "radio-player/1.0" },
			signal: AbortSignal.any([signal, connecting.signal]),
		});
		if (!response.ok) {
			await response.body?.cancel();
			throw new Error(`the station answers with HTTP ${response.status}`);
		}
		return response;
	} finally {
		clearTimeout(timer);
	}
}

async function sendStream(
	url: string,
	mimeType: string,
	tap: StreamTap,
	request: IncomingMessage,
	response: ServerResponse,
): Promise<void> {
	const headers = {
		"Content-Type": mimeType,
		"Accept-Ranges": "none",
		Connection: "close",
		"transferMode.dlna.org": "Streaming",
		// OP=00: no seeking.
		"contentFeatures.dlna.org":
			"DLNA.ORG_OP=00;DLNA.ORG_CI=0;DLNA.ORG_FLAGS=01700000000000000000000000000000",
	};
	// Send the plain stream, like radio stations do: not every device understands chunks.
	response.removeHeader("Transfer-Encoding");
	if (request.method === "HEAD") {
		response.writeHead(200, headers).end();
		return;
	}
	const hangUp = new AbortController();
	response.on("close", () => hangUp.abort());
	const { body } = await openStream(url, hangUp.signal);
	if (!body) throw new Error("the station sends nothing");
	response.writeHead(200, headers);
	const observe = tap.connect();
	await pipeline(
		Readable.fromWeb(body as ReadableStream),
		async function* (chunks: AsyncIterable<Uint8Array>) {
			for await (const chunk of chunks) {
				observe(chunk);
				yield chunk;
			}
		},
		response,
	);
}

/** Serves a local file to the device at `host`. */
export const serveTrack = (path: string, mimeType: string, host: string) =>
	serve(host, extname(path).toLowerCase(), (request, response) =>
		sendFile(path, mimeType, request, response),
	);

/**
 * Relays a radio station to the device at `host`: many devices can't play from
 * HTTPS addresses or follow redirects themselves.
 */
export async function serveStream(
	url: string,
	mimeType: string,
	host: string,
	tap: StreamTap,
): Promise<MediaServer> {
	// Try it first: a device wouldn't tell why it can't play.
	const trial = new AbortController();
	await openStream(url, trial.signal);
	trial.abort();
	return serve(host, "", (request, response) =>
		sendStream(url, mimeType, tap, request, response),
	);
}

/**
 * Runs a server for the device at `host`, at an address that can't be guessed
 * and only on the network that leads to the device.
 */
async function serve(
	host: string,
	extension: string,
	send: (request: IncomingMessage, response: ServerResponse) => Promise<void>,
): Promise<MediaServer> {
	const address = await localAddressFor(host);
	const urlPath = `/${randomUUID()}${extension}`;

	const server = createServer((request, response) => {
		if (request.url !== urlPath) {
			response.writeHead(404).end();
		} else if (request.method !== "GET" && request.method !== "HEAD") {
			response.writeHead(405, { Allow: "GET, HEAD" }).end();
		} else {
			send(request, response).catch(() => {
				// File or station unavailable, or the device hung up (normal when it seeks).
				if (response.headersSent) response.destroy();
				else response.writeHead(500).end();
			});
		}
	});
	server.listen(0, address);
	await once(server, "listening");

	const { port } = server.address() as AddressInfo;
	return {
		url: `http://${address}:${port}${urlPath}`,
		close: () => {
			server.close();
			server.closeAllConnections();
		},
	};
}
