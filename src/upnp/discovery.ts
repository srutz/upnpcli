import { createSocket, type Socket } from "node:dgram";
import { networkInterfaces } from "node:os";
import { fetchDescription, type UpnpDevice } from "./description.js";

const SSDP_ADDRESS = "239.255.255.250";
const SSDP_PORT = 1900;
/** Seconds devices may wait before answering. */
const MX = 2;
const LISTEN_MS = 4000;
/** UDP is lossy, so each search is sent more than once. */
const SEND_AT_MS = [0, 700];

// Some devices only answer searches for their specific type.
const SEARCH_TARGETS = [
	"upnp:rootdevice",
	"urn:schemas-upnp-org:device:MediaRenderer:1",
	"urn:schemas-upnp-org:device:MediaServer:1",
];

export interface DiscoveryResult {
	devices: UpnpDevice[];
	/** Devices that answered but whose description could not be read. */
	failed: number;
}

function searchMessage(target: string): string {
	return [
		"M-SEARCH * HTTP/1.1",
		`HOST: ${SSDP_ADDRESS}:${SSDP_PORT}`,
		'MAN: "ssdp:discover"',
		`MX: ${MX}`,
		`ST: ${target}`,
		"",
		"",
	].join("\r\n");
}

export function parseLocation(message: string): string | undefined {
	const location = /^location:[ \t]*(\S+)/im.exec(message)?.[1];
	return location && /^https?:\/\//i.test(location) ? location : undefined;
}

function localAddresses(): string[] {
	return Object.values(networkInterfaces())
		.flatMap((addresses) => addresses ?? [])
		.filter((a) => a.family === "IPv4" && !a.internal)
		.map((a) => a.address);
}

/** Opens a socket on one interface; resolves to undefined if it can't be used. */
function openSocket(address: string): Promise<Socket | undefined> {
	return new Promise((resolve) => {
		const socket = createSocket("udp4");
		socket.once("error", () => {
			socket.close();
			resolve(undefined);
		});
		socket.bind(0, address, () => {
			try {
				socket.setMulticastInterface(address);
				socket.setMulticastTTL(2);
			} catch {
				socket.close();
				resolve(undefined);
				return;
			}
			socket.removeAllListeners("error");
			// An interface going away mid-scan must not crash the app.
			socket.on("error", () => {});
			resolve(socket);
		});
	});
}

/**
 * Searches all network interfaces for UPnP devices.
 * `onDevice` is called for each device as soon as it is known.
 */
export async function discover(
	onDevice: (device: UpnpDevice) => void,
): Promise<DiscoveryResult> {
	const sockets = (await Promise.all(localAddresses().map(openSocket))).filter(
		(socket) => socket !== undefined,
	);
	if (sockets.length === 0) throw new Error("No usable network interface");

	const devices = new Map<string, UpnpDevice>();
	const lookups = new Map<string, Promise<void>>();
	let failed = 0;

	const lookup = async (location: string) => {
		try {
			const device = await fetchDescription(location);
			// The same device can answer on several interfaces.
			if (devices.has(device.udn)) return;
			devices.set(device.udn, device);
			onDevice(device);
		} catch {
			failed++;
		}
	};

	for (const socket of sockets) {
		socket.on("message", (message) => {
			const location = parseLocation(message.toString());
			if (location && !lookups.has(location)) {
				lookups.set(location, lookup(location));
			}
		});
	}

	const timers = SEND_AT_MS.map((delay) =>
		setTimeout(() => {
			for (const socket of sockets) {
				for (const target of SEARCH_TARGETS) {
					// Errors are expected on interfaces without multicast.
					socket.send(searchMessage(target), SSDP_PORT, SSDP_ADDRESS, () => {});
				}
			}
		}, delay),
	);

	await new Promise((resolve) => setTimeout(resolve, LISTEN_MS));
	timers.forEach(clearTimeout);
	for (const socket of sockets) socket.close();
	await Promise.all(lookups.values());

	return { devices: [...devices.values()], failed };
}
