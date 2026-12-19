import { useCallback, useEffect, useRef, useState } from "react";
import type { UpnpDevice } from "../upnp/description.js";
import { discover } from "../upnp/discovery.js";

const byName = (a: UpnpDevice, b: UpnpDevice) =>
	a.name.localeCompare(b.name) || a.udn.localeCompare(b.udn);

export interface Devices {
	devices: UpnpDevice[];
	scanning: boolean;
	/** Devices that answered the last scan but could not be read. */
	failed: number;
	error?: string;
	rescan: () => void;
}

/** Scans once on start; `rescan` scans again. */
export function useDevices(): Devices {
	const [devices, setDevices] = useState<UpnpDevice[]>([]);
	const [scanning, setScanning] = useState(false);
	const [failed, setFailed] = useState(0);
	const [error, setError] = useState<string>();
	const running = useRef(false);

	const rescan = useCallback(async () => {
		if (running.current) return;
		running.current = true;
		setScanning(true);
		setError(undefined);
		try {
			// Known devices stay listed during the scan and are dropped at the
			// end if they didn't answer.
			const result = await discover((device) =>
				setDevices((known) =>
					[...known.filter((d) => d.udn !== device.udn), device].sort(byName),
				),
			);
			setDevices(result.devices.sort(byName));
			setFailed(result.failed);
		} catch (e) {
			setError(e instanceof Error ? e.message : String(e));
		} finally {
			running.current = false;
			setScanning(false);
		}
	}, []);

	useEffect(() => {
		void rescan();
	}, [rescan]);

	return { devices, scanning, failed, error, rescan };
}
