import { Box, Text } from "ink";
import { useState } from "react";
import { describeKind, type UpnpDevice } from "../upnp/description.js";
import { DeviceDetails } from "./DeviceDetails.js";
import { Menu } from "./Menu.js";

interface Props {
	devices: UpnpDevice[];
	scanning: boolean;
	onBack: () => void;
}

export function DevicesScreen({ devices, scanning, onBack }: Props) {
	const [openUdn, setOpenUdn] = useState<string>();
	const [lastUdn, setLastUdn] = useState<string>();
	const open = devices.find((device) => device.udn === openUdn);

	if (open) {
		return <DeviceDetails device={open} onBack={() => setOpenUdn(undefined)} />;
	}

	return (
		<Box flexDirection="column">
			{devices.length === 0 && (
				<Text dimColor>
					{scanning ? "Looking for devices…" : "No devices found."}
				</Text>
			)}
			<Menu
				items={devices.map((device) => ({
					value: device.udn,
					label: device.name,
					hint: describeKind(device),
				}))}
				initialValue={lastUdn}
				onSelect={(udn) => {
					setLastUdn(udn);
					setOpenUdn(udn);
				}}
				onBack={onBack}
			/>
		</Box>
	);
}
