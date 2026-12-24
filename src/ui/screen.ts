import { type Key, useInput } from "ink";
import { createContext, useContext } from "react";

export interface ScreenState {
	/** False while the player controls have the keyboard. */
	focused: boolean;
	/** Terminal rows taken up by everything around the screen. */
	reservedRows: number;
	/** True while ← and → skip within the playing track. */
	seeking: boolean;
	/** Gives the keyboard to the player controls. */
	focusControls: () => void;
}

export const ScreenContext = createContext<ScreenState>({
	focused: true,
	reservedRows: 0,
	seeking: false,
	focusControls: () => {},
});

/**
 * Ctrl+P/N always change the volume, whatever has the keyboard.
 * Not Ctrl or Shift with arrows: macOS or its Terminal may swallow those.
 */
export function isVolumeKey(input: string, key: Key): boolean {
	return key.ctrl && (input === "p" || input === "n");
}

/** Like `useInput`, but leaves out the volume keys, and is silent while the player controls have the keyboard. */
export function useScreenInput(
	handler: (input: string, key: Key) => void,
): void {
	const { focused } = useContext(ScreenContext);
	useInput(
		(input, key) => {
			if (!isVolumeKey(input, key)) handler(input, key);
		},
		{ isActive: focused },
	);
}
