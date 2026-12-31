import { CommandError, helperRunner, type WindowRunner } from "./runner";

export type Frame = { x: number; y: number; width: number; height: number };

export type Display = {
	/** A stable identifier that survives reconnecting the display. */
	id: string;
	name: string;
	frame: Frame;
	/** The usable area, without the menu bar and the Dock. */
	visible: Frame;
};

export type AppWindow = {
	id: number;
	pid: number;
	app: string;
	bundleId: string;
	title: string;
	frame: Frame;
	/** The display that holds most of the window. */
	display: string;
};

export type App = { bundleId: string; name: string };

/** What the helper sees on screen right now. */
export type Snapshot = {
	trusted: boolean;
	displays: Display[];
	/** Standard, resizable windows on the current desktop, front to back. Empty without Accessibility access. */
	windows: AppWindow[];
	apps: App[];
	frontmostPid: number | null;
	focusedId: number | null;
};

export type Placement = { id: number; pid: number; frame?: Frame; raise?: boolean };

export type ApplyResult = {
	/** The frame each window ended up with, which can differ from the requested one. */
	frames: Record<string, Frame>;
	missing: number[];
};

export type WindowErrorCode = "notAllowed" | "timeout" | "failed";

export class WindowError extends Error {
	constructor(
		readonly code: WindowErrorCode,
		message: string,
	) {
		super(message);
		this.name = "WindowError";
	}
}

export const NOT_ALLOWED =
	"Allow Stream Deck to control your Mac in System Settings › Privacy & Security › Accessibility.";

type HelperResult<T> = { status: "ok"; value: T } | { status: "error"; message: string };

/** Reads and moves windows through the native helper. */
export class WindowClient {
	constructor(private readonly runner: WindowRunner = helperRunner) {}

	/** Lists displays, windows, and running apps. */
	snapshot(): Promise<Snapshot> {
		return this.call<Snapshot>("list");
	}

	/** Moves, resizes, raises, and focuses windows, and reports where each one ended up. */
	apply(placements: Placement[], focus?: { id: number; pid: number }): Promise<ApplyResult> {
		return this.call<ApplyResult>("apply", [JSON.stringify({ placements, focus })]);
	}

	/** Asks macOS for Accessibility access, which shows the system prompt the first time. */
	async promptAccess(): Promise<boolean> {
		return this.call<boolean>("prompt");
	}

	async openAccessibilitySettings(): Promise<void> {
		await this.call<boolean>("open-settings");
	}

	private async call<T>(command: string, args: string[] = []): Promise<T> {
		let output: string;
		try {
			output = await this.runner.run(command, args);
		} catch (error) {
			if (error instanceof CommandError && error.timedOut) {
				throw new WindowError("timeout", "Moving windows took too long. Try again.");
			}
			const detail = error instanceof Error ? error.message : String(error);
			throw new WindowError("failed", `Couldn't reach the window helper: ${detail}`);
		}

		let result: HelperResult<T>;
		try {
			result = JSON.parse(output) as HelperResult<T>;
		} catch {
			throw new WindowError("failed", "The window helper returned an unreadable answer.");
		}
		if (result.status === "ok") return result.value;
		if (result.message === "notAllowed") throw new WindowError("notAllowed", NOT_ALLOWED);
		throw new WindowError("failed", result.message);
	}
}

/** Whether two frames are the same, allowing for rounding. */
export function sameFrame(a: Frame, b: Frame, tolerance = 2): boolean {
	return (
		Math.abs(a.x - b.x) <= tolerance &&
		Math.abs(a.y - b.y) <= tolerance &&
		Math.abs(a.width - b.width) <= tolerance &&
		Math.abs(a.height - b.height) <= tolerance
	);
}
