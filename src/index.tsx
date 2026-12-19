#!/usr/bin/env node
import { render } from "ink";
import { App } from "./ui/App.js";

if (!process.stdin.isTTY || !process.stdout.isTTY) {
	console.error("upnpcli needs an interactive terminal.");
	process.exit(1);
}

render(<App />, { alternateScreen: true });
