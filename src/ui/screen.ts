import { type Key, useInput } from "ink";
import { createContext, useContext } from "react";

export interface ScreenState {
	/** False while the player controls have the keyboard. */
	focused: boolean;
	/** Terminal rows taken up by everything around the screen. */
	reservedRows: number;
}

export const ScreenContext = createContext<ScreenState>({
	focused: true,
	reservedRows: 0,
});

/** Like `useInput`, but silent while the player controls have the keyboard. */
export function useScreenInput(
	handler: (input: string, key: Key) => void,
): void {
	const { focused } = useContext(ScreenContext);
	useInput(handler, { isActive: focused });
}
