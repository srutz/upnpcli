import { XMLParser } from "fast-xml-parser";

export interface UpnpService {
	type: string;
	controlUrl: string;
}

export interface UpnpDevice {
	/** Unique device name; stable across restarts and IP changes. */
	udn: string;
	name: string;
	manufacturer: string;
	model: string;
	/** URL of the description document. */
	location: string;
	/** Device types of the root device and everything embedded in it. */
	types: string[];
	/** Services of the root device and everything embedded in it. */
	services: UpnpService[];
}

const FETCH_TIMEOUT_MS = 4000;
const RETRY_DELAY_MS = 500;

const parser = new XMLParser({
	removeNSPrefix: true,
	parseTagValue: false,
	isArray: (name) => name === "device" || name === "service",
});

type XmlNode = Record<string, unknown>;

function child(node: XmlNode | undefined, key: string): XmlNode | undefined {
	const value = node?.[key];
	return typeof value === "object" && value !== null
		? (value as XmlNode)
		: undefined;
}

function children(node: XmlNode | undefined, key: string): XmlNode[] {
	const value = node?.[key];
	return Array.isArray(value)
		? value.filter((v) => typeof v === "object" && v !== null)
		: [];
}

/** Reads a text value, dropping control characters so devices can't send escape codes to the terminal. */
function text(node: XmlNode, key: string): string {
	const value = node[key];
	return typeof value === "string"
		? value.replace(/\p{Cc}+/gu, " ").trim()
		: "";
}

export function parseDescription(xml: string, location: string): UpnpDevice {
	const root = child(parser.parse(xml), "root");
	const device = children(root, "device")[0];
	if (!root || !device) throw new Error("Not a UPnP device description");

	const udn = text(device, "UDN");
	if (!udn) throw new Error("Device description has no UDN");

	const base = text(root, "URLBase") || location;
	const types: string[] = [];
	const services: UpnpService[] = [];

	const visit = (node: XmlNode) => {
		types.push(text(node, "deviceType"));
		for (const service of children(child(node, "serviceList"), "service")) {
			const url = URL.parse(text(service, "controlURL"), base);
			if (url) {
				services.push({
					type: text(service, "serviceType"),
					controlUrl: url.href,
				});
			}
		}
		children(child(node, "deviceList"), "device").forEach(visit);
	};
	visit(device);

	return {
		udn,
		name: text(device, "friendlyName") || udn,
		manufacturer: text(device, "manufacturer"),
		model: text(device, "modelName"),
		location,
		types,
		services,
	};
}

async function fetchText(url: string): Promise<string> {
	const response = await fetch(url, {
		signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
	});
	if (!response.ok) throw new Error(`HTTP ${response.status}`);
	return response.text();
}

export async function fetchDescription(location: string): Promise<UpnpDevice> {
	// Small embedded web servers drop requests now and then, so try twice.
	const xml = await fetchText(location).catch(async () => {
		await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
		return fetchText(location);
	});
	return parseDescription(xml, location);
}

function hasType(device: UpnpDevice, type: string): boolean {
	return device.types.some((t) => t.includes(`:device:${type}:`));
}

/** Can play media (TV, speaker, ...). */
export const isRenderer = (device: UpnpDevice) =>
	hasType(device, "MediaRenderer");

/** Offers a browsable media library (NAS, router, ...). */
export const isServer = (device: UpnpDevice) => hasType(device, "MediaServer");

/** Short human-readable role, e.g. "Player" or "Library". */
export function describeKind(device: UpnpDevice): string {
	const roles = [
		isRenderer(device) && "Player",
		isServer(device) && "Library",
	].filter(Boolean);
	if (roles.length > 0) return roles.join(" + ");
	// "urn:schemas-upnp-org:device:InternetGatewayDevice:1" -> "InternetGatewayDevice"
	return device.types[0]?.split(":")[3] || "Unknown";
}
