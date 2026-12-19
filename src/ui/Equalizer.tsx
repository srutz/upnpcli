import { Box, Text, useAnimation, useWindowSize } from "ink";
import { useEffect, useState } from "react";
import type { NowPlaying } from "../player/player.js";
import { Spectrum } from "../player/spectrum.js";

/** Terminal rows the equalizer takes up. */
export const EQUALIZER_ROWS = 4;
/** In a smaller terminal, there would be no room left for the screens. */
export const EQUALIZER_MIN_TERMINAL_ROWS = 24;

const FRAME_MS = 66;
const MAX_BANDS = 32;
/** Two for the bar and one for the gap. */
const BAND_COLUMNS = 3;
const BLOCKS = " ▁▂▃▄▅▆▇█";
/** From top to bottom. */
const ROW_COLORS = ["red", "yellow", "green", "green"];

/** Moving bars for the music we are playing, from low to high tones. */
export function Equalizer({ current }: { current: NowPlaying }) {
	const { audio } = current.media;
	const { columns } = useWindowSize();
	const [spectrum, setSpectrum] = useState<Spectrum>();
	// Renders again for every frame.
	useAnimation({ interval: FRAME_MS });

	useEffect(() => {
		const next = new Spectrum(audio);
		setSpectrum(next);
		return () => next.close();
	}, [audio]);
	useEffect(() => spectrum?.follow(current), [spectrum, current]);

	if (spectrum?.error) {
		return (
			<Box height={EQUALIZER_ROWS}>
				<Text color="yellow" wrap="truncate">
					{spectrum.error}
				</Text>
			</Box>
		);
	}

	// Six columns are used by the margins and the border.
	const bands = Math.max(
		1,
		Math.min(MAX_BANDS, Math.floor((columns - 6) / BAND_COLUMNS)),
	);
	const levels = spectrum?.levels(bands) ?? [];
	return (
		<Box flexDirection="column" height={EQUALIZER_ROWS}>
			{ROW_COLORS.map((color, row) => {
				const below = EQUALIZER_ROWS - 1 - row;
				const line = levels.map((level) => {
					const eighths = Math.round((level * EQUALIZER_ROWS - below) * 8);
					const block = BLOCKS[Math.max(0, Math.min(8, eighths))] ?? " ";
					return `${block}${block} `;
				});
				return (
					// biome-ignore lint/suspicious/noArrayIndexKey: the rows never move
					<Text key={row} color={color} wrap="truncate">
						{line.join("") || " "}
					</Text>
				);
			})}
		</Box>
	);
}
