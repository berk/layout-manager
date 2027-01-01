import { SetupError } from "../key";
import {
	type AppWindow,
	type Display,
	type Frame,
	type Placement,
	sameFrame,
	type Snapshot,
	type WindowClient,
} from "../windows/client";
import { Arranger, targetDisplay } from "./cycle";
import { centeredFrame, findPlacement, type PlacementOption, placementFrames } from "./placements";

export type MoveRequest = {
	placementId: string;
	/** A display id, or empty for the display holding the front window. */
	display: string;
	gap: number;
};

type Saved = { pid: number; frame: Frame };

type WindowAccess = Pick<WindowClient, "snapshot" | "apply">;

const NOT_ALLOWED_MESSAGE =
	"Allow Stream Deck to control your Mac in System Settings › Privacy & Security › Accessibility.";

/** Moves the front window, or arranges several windows, using the standard macOS placements. */
export class Mover {
	private readonly previous = new Map<number, Saved>();

	constructor(
		private readonly windows: WindowAccess,
		private readonly arranger: Arranger,
	) {}

	move(request: MoveRequest): Promise<void> {
		return this.arranger.exclusive(async () => {
			const snapshot = await this.snapshot();
			const display = targetDisplay(snapshot, request.display);
			const placement = findPlacement(request.placementId);
			if (placement.kind === "previous") await this.restore(snapshot);
			else if (placement.kind === "arrange") await this.arrange(placement, display, request.gap, snapshot);
			else await this.placeFront(placement, display, request.gap, snapshot);
		});
	}

	/** Whether the front window can go back to the size it had before it was moved. */
	async canRestore(): Promise<boolean> {
		const snapshot = await this.windows.snapshot();
		if (!snapshot.trusted) return false;
		const window = frontWindow(snapshot);
		return window !== undefined && this.previous.has(window.id);
	}

	/** Whether the front window already sits in this placement. */
	async isActive(request: MoveRequest): Promise<boolean> {
		const snapshot = await this.windows.snapshot();
		if (!snapshot.trusted || snapshot.displays.length === 0) return false;
		const window = frontWindow(snapshot);
		if (!window) return false;
		const placement = findPlacement(request.placementId);
		if (placement.kind === "previous") return false;
		const display = targetDisplay(snapshot, request.display);
		const target = this.targetFrame(placement, window, display, request.gap);
		return target !== undefined && sameFrame(window.frame, target);
	}

	private async snapshot(): Promise<Snapshot> {
		const snapshot = await this.windows.snapshot();
		if (!snapshot.trusted) throw new SetupError(NOT_ALLOWED_MESSAGE);
		if (snapshot.displays.length === 0) throw new SetupError("No display was found.");
		return snapshot;
	}

	private async placeFront(placement: PlacementOption, display: Display, gap: number, snapshot: Snapshot): Promise<void> {
		const window = frontWindow(snapshot);
		if (!window) throw new SetupError("There is no window to move.");
		const frame = this.targetFrame(placement, window, display, gap);
		if (!frame) throw new SetupError("That placement can't be used right now.");
		this.remember(window);
		await this.apply([{ id: window.id, pid: window.pid, frame, raise: true }], window);
	}

	private async arrange(placement: PlacementOption, display: Display, gap: number, snapshot: Snapshot): Promise<void> {
		const windows = arrangeOrder(snapshot, display);
		if (windows.length === 0) throw new SetupError("There are no windows to arrange on this display.");
		const frames = placementFrames(placement, display.visible, gap);
		const moving = windows.slice(0, frames.length);
		const placements: Placement[] = moving.map((window, index) => {
			this.remember(window);
			return { id: window.id, pid: window.pid, frame: frames[index], raise: true };
		});
		await this.apply(placements, moving[0]);
	}

	private async restore(snapshot: Snapshot): Promise<void> {
		const window = frontWindow(snapshot);
		if (!window) throw new SetupError("There is no window to restore.");
		const saved = this.previous.get(window.id);
		if (!saved) throw new SetupError("There is nothing to restore.");
		await this.apply([{ id: window.id, pid: window.pid, frame: saved.frame, raise: true }], window);
		this.previous.delete(window.id);
	}

	private targetFrame(placement: PlacementOption, window: AppWindow, display: Display, gap: number): Frame | undefined {
		if (placement.kind === "center") return centeredFrame(window.frame, display.visible);
		if (placement.kind === "fill" || placement.kind === "tile") return placementFrames(placement, display.visible, gap)[0];
		return undefined;
	}

	private remember(window: AppWindow): void {
		if (!this.previous.has(window.id)) this.previous.set(window.id, { pid: window.pid, frame: window.frame });
	}

	private async apply(placements: Placement[], focus: AppWindow): Promise<void> {
		const result = await this.windows.apply(placements, { id: focus.id, pid: focus.pid });
		for (const id of result.missing) this.previous.delete(id);
	}
}

/** The window a Move Window key acts on: the focused window, or the frontmost one. */
export function frontWindow(snapshot: Snapshot): AppWindow | undefined {
	return snapshot.windows.find((window) => window.id === snapshot.focusedId) ?? snapshot.windows[0];
}

/** Windows for Arrange: the front window first, then the others on that display from front to back. */
export function arrangeOrder(snapshot: Snapshot, display: Display): AppWindow[] {
	const onDisplay = snapshot.windows.filter((window) => window.display === display.id);
	const front = frontWindow(snapshot);
	if (!front || front.display !== display.id) return onDisplay;
	return [front, ...onDisplay.filter((window) => window.id !== front.id)];
}
