import { randomUUID } from "node:crypto";
import { createSocket } from "node:dgram";
import { once } from "node:events";
import { open } from "node:fs/promises";
import {
	createServer,
	type IncomingMessage,
	type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { extname } from "node:path";
import { pipeline } from "node:stream/promises";

export interface TrackServer {
	url: string;
	close: () => void;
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

/**
 * Serves one file to the device at `host`, at an address that can't be guessed
 * and only on the network that leads to the device.
 */
export async function serveTrack(
	path: string,
	mimeType: string,
	host: string,
): Promise<TrackServer> {
	const address = await localAddressFor(host);
	const urlPath = `/${randomUUID()}${extname(path).toLowerCase()}`;

	const server = createServer((request, response) => {
		if (request.url !== urlPath) {
			response.writeHead(404).end();
		} else if (request.method !== "GET" && request.method !== "HEAD") {
			response.writeHead(405, { Allow: "GET, HEAD" }).end();
		} else {
			sendFile(path, mimeType, request, response).catch(() => {
				// File unreadable, or the device hung up (normal when it seeks).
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
