import type { WindowRunner } from "../src/windows/runner";
import type { Frame } from "../src/windows/client";

export type FakeWindow = {
	id: number;
	pid: number;
	app: string;
	bundleId: string;
	frame: Frame;
	display?: string;
};

const DISPLAY = {
	id: "main",
	name: "Main",
	frame: { x: 0, y: 0, width: 1000, height: 800 },
	visible: { x: 0, y: 20, width: 1000, height: 780 },
};

/** A stand-in for the native helper that keeps windows in memory. */
export class FakeWindows implements WindowRunner {
	trusted = true;
	windows: FakeWindow[];
	focusedId: number | null;
	applied: string[] = [];
	/** Apps that ignore resizes smaller than this width. */
	minWidth = 0;

	constructor(windows: FakeWindow[]) {
		this.windows = windows.map((window) => ({ ...window, frame: { ...window.frame } }));
		this.focusedId = windows[0]?.id ?? null;
	}

	window(id: number): FakeWindow {
		return this.windows.find((window) => window.id === id)!;
	}

	async run(command: string, args: string[] = []): Promise<string> {
		if (command === "prompt" || command === "open-settings") return JSON.stringify({ status: "ok", value: true });
		if (command === "list") {
			return JSON.stringify({
				status: "ok",
				value: {
					trusted: this.trusted,
					displays: [DISPLAY, { ...DISPLAY, id: "side", name: "Side", visible: { x: 1000, y: 0, width: 600, height: 600 } }],
					windows: this.trusted
						? this.windows.map((window) => ({
								...window,
								title: window.app,
								display: window.display ?? "main",
							}))
						: [],
					apps: [...new Map(this.windows.map((w) => [w.bundleId, { bundleId: w.bundleId, name: w.app }])).values()],
					frontmostPid: this.windows.find((w) => w.id === this.focusedId)?.pid ?? null,
					focusedId: this.trusted ? this.focusedId : null,
				},
			});
		}
		if (command === "apply") {
			if (!this.trusted) return JSON.stringify({ status: "error", message: "notAllowed" });
			const request = JSON.parse(args[0]) as { placements: { id: number; frame?: Frame }[]; focus?: { id: number } };
			const frames: Record<string, Frame> = {};
			const missing: number[] = [];
			for (const placement of request.placements) {
				const window = this.windows.find((w) => w.id === placement.id);
				if (!window) {
					missing.push(placement.id);
					continue;
				}
				if (placement.frame) {
					window.frame = { ...placement.frame, width: Math.max(placement.frame.width, this.minWidth) };
				}
				frames[String(window.id)] = { ...window.frame };
			}
			if (request.focus) this.focusedId = request.focus.id;
			this.applied.push(request.placements.map((p) => p.id).join(","));
			return JSON.stringify({ status: "ok", value: { frames, missing } });
		}
		return JSON.stringify({ status: "error", message: "Unknown command." });
	}
}

export const frame = (x: number, y: number, width = 300, height = 200): Frame => ({ x, y, width, height });
