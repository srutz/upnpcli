import { useEffect, useState } from "react";
import { printable } from "../library/scan.js";
import { isAddress, stationAt } from "../radio/address.js";
import { type Station, searchStations } from "../radio/stations.js";

export interface StationSearch {
	stations: Station[];
	searching: boolean;
	error?: string;
}

/** Wait for a pause in typing, so that not every letter is a request. */
const TYPING_DELAY_MS = 400;
/** Longer, to not connect to half an address. */
const ADDRESS_DELAY_MS = 1000;

/** fetch() hides the interesting part in the cause. */
function describe(error: unknown): string {
	if (!(error instanceof Error)) return String(error);
	const { message } = error.cause instanceof Error ? error.cause : error;
	return printable(message);
}

/** Searches the station directory, or looks up the stream if the query is an address. */
export function useStations(query: string): StationSearch {
	const [state, setState] = useState<StationSearch>({
		stations: [],
		searching: true,
	});

	useEffect(() => {
		const controller = new AbortController();
		const { signal } = controller;
		const address = isAddress(query);
		const find = async () =>
			address
				? [await stationAt(query, signal)]
				: await searchStations(query, signal);
		// Earlier results stay listed until the new ones arrive.
		setState(({ stations }) => ({ stations, searching: true }));
		const timer = setTimeout(
			() =>
				find().then(
					(stations) => {
						if (!signal.aborted) setState({ stations, searching: false });
					},
					(error) => {
						if (signal.aborted) return;
						setState({
							stations: [],
							searching: false,
							error: `${address ? "Can't use this address" : "Station directory unavailable"}: ${describe(error)}`,
						});
					},
				),
			address ? ADDRESS_DELAY_MS : query ? TYPING_DELAY_MS : 0,
		);
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	}, [query]);

	return state;
}
