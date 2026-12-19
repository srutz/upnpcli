import { useEffect, useState } from "react";
import { Player, type PlayerState } from "../player/player.js";

export interface Playback extends PlayerState {
	player: Player;
}

export function usePlayer(): Playback {
	const [state, setState] = useState<PlayerState>({});
	const [player] = useState(() => new Player(setState));

	// The music is streamed from this process, so it ends when the app does.
	useEffect(() => () => player.stop(), [player]);

	return { ...state, player };
}
