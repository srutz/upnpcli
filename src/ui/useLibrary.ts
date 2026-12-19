import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type ScanResult, scanFolder, type Track } from "../library/scan.js";

export interface FolderState extends ScanResult {
	scanning: boolean;
	error?: string;
}

export interface Library {
	/** Scan state by folder path. */
	folders: Record<string, FolderState>;
	/** Tracks of all folders, without duplicates. */
	tracks: Track[];
	scanning: boolean;
	rescan: () => void;
}

const { compare } = new Intl.Collator(undefined, { numeric: true });

/** Scans every folder on start and whenever one is added; `rescan` scans all again. */
export function useLibrary(paths: string[]): Library {
	const [folders, setFolders] = useState<Record<string, FolderState>>({});
	const running = useRef(new Set<string>());
	const known = useRef<string[]>([]);
	const abort = useRef<AbortController>(undefined);

	const scan = useCallback(async (path: string) => {
		const signal = abort.current?.signal;
		if (!signal || running.current.has(path)) return;
		running.current.add(path);

		const update = (change: Partial<FolderState>) => {
			if (signal.aborted) return;
			setFolders((all) => ({
				...all,
				[path]: {
					...(all[path] ?? { tracks: [], unreadable: 0, scanning: false }),
					...change,
				},
			}));
		};

		// Known tracks stay listed during a rescan.
		update({ scanning: true, error: undefined });
		try {
			update(await scanFolder(path, signal));
		} catch (e) {
			update({
				tracks: [],
				unreadable: 0,
				error: e instanceof Error ? e.message : String(e),
			});
		} finally {
			running.current.delete(path);
			update({ scanning: false });
		}
	}, []);

	useEffect(() => {
		// Stops scans on quit; they would keep the process alive.
		const controller = new AbortController();
		abort.current = controller;
		return () => controller.abort();
	}, []);

	useEffect(() => {
		const added = paths.filter((path) => !known.current.includes(path));
		known.current = paths;
		for (const path of added) void scan(path);
	}, [paths, scan]);

	const rescan = useCallback(() => {
		for (const path of known.current) void scan(path);
	}, [scan]);

	const tracks = useMemo(() => {
		const byPath = new Map<string, Track>();
		for (const path of paths) {
			for (const track of folders[path]?.tracks ?? []) {
				byPath.set(track.path, track);
			}
		}
		return [...byPath.values()].sort((a, b) => compare(a.path, b.path));
	}, [paths, folders]);

	const scanning = paths.some((path) => folders[path]?.scanning);

	return { folders, tracks, scanning, rescan };
}
