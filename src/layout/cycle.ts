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
import { cellFrames, type Layout } from "./layouts";

/** Everything a Layout key needs to arrange windows. */
export type Arrangement = {
	layout: Layout;
	/** Bundle identifiers assigned to cells, by cell index. */
	apps: string[];
	rotate: boolean;
	includeExtra: boolean;
	/** A display id, or empty for the display holding the frontmost window. */
	display: string;
	gap: number;
};

type Tracked = {
	pid: number;
	/** Where the window was before the first arrangement. */
	original: Frame;
	/** Where the plugin last put the window. */
	applied?: Frame;
};

type Session = {
	displayId: string;
	/** The key whose arrangement is showing, if any. */
	keyId?: string;
	signature?: string;
	/** Windows in cycle order, with `null` for each empty cell when there are fewer windows than cells. */
	order: (number | null)[];
	/** How far the order has been rotated. */
	step: number;
	/** How many presses show an arrangement before the windows go back. */
	steps: number;
	windows: Map<number, Tracked>;
};

export type KeyState = {
	active: boolean;
	/** The current step and the number of steps, while rotating. */
	step?: [number, number];
};

type WindowAccess = Pick<WindowClient, "snapshot" | "apply">;

/** Arranges windows on each display and remembers where they were. */
export class Arranger {
	private readonly sessions = new Map<string, Session>();
	private queue: Promise<unknown> = Promise.resolve();
	private readonly listeners = new Set<() => void>();

	constructor(private readonly windows: WindowAccess) {}

	/** Runs tasks one at a time, so fast repeated presses stay in order. */
	exclusive<T>(task: () => Promise<T>): Promise<T> {
		const run = this.queue.then(task, task);
		this.queue = run.catch(() => undefined);
		return run;
	}

	onChange(listener: () => void): void {
		this.listeners.add(listener);
	}

	/** Handles one press of a Layout key. */
	press(keyId: string, arrangement: Arrangement): Promise<void> {
		return this.exclusive(async () => {
			const snapshot = await this.snapshot();
			const display = targetDisplay(snapshot, arrangement.display);
			const session = this.validSession(display.id, snapshot);

			if (session?.keyId === keyId && session.signature === signatureOf(arrangement)) {
				if (session.step + 1 < session.steps) {
					session.step += 1;
					await this.show(session, arrangement, snapshot);
				} else {
					await this.restore(session, snapshot);
				}
			} else {
				await this.start(keyId, arrangement, display, snapshot, session);
			}
			this.changed();
		});
	}

	/** Puts every window on the display back where it was before the first arrangement. */
	undo(displayId = ""): Promise<boolean> {
		return this.exclusive(async () => {
			const snapshot = await this.snapshot();
			const display = targetDisplay(snapshot, displayId);
			const session = this.validSession(display.id, snapshot);
			if (!session) return false;
			await this.restore(session, snapshot);
			this.changed();
			return true;
		});
	}

	/** Whether any windows on the display can be put back. */
	async canUndo(displayId = ""): Promise<boolean> {
		const snapshot = await this.windows.snapshot();
		if (!snapshot.trusted) return false;
		const display = targetDisplay(snapshot, displayId);
		return this.validSession(display.id, snapshot) !== undefined;
	}

	/** What a key should show: whether its arrangement is up, and the rotation step. */
	async keyState(keyId: string, arrangement: Arrangement): Promise<KeyState> {
		const snapshot = await this.windows.snapshot();
		if (!snapshot.trusted || snapshot.displays.length === 0) return { active: false };
		const display = targetDisplay(snapshot, arrangement.display);
		const session = this.validSession(display.id, snapshot);
		if (session?.keyId !== keyId || session.signature !== signatureOf(arrangement)) return { active: false };
		return {
			active: true,
			step: arrangement.rotate && session.steps > 1 ? [session.step + 1, session.steps] : undefined,
		};
	}

	private async snapshot(): Promise<Snapshot> {
		const snapshot = await this.windows.snapshot();
		if (!snapshot.trusted) throw new SetupError(NOT_ALLOWED_MESSAGE);
		if (snapshot.displays.length === 0) throw new SetupError("No display was found.");
		return snapshot;
	}

	/** The session for a display, unless the user has since moved, resized, or closed its windows. */
	private validSession(displayId: string, snapshot: Snapshot): Session | undefined {
		const session = this.sessions.get(displayId);
		if (!session) return undefined;
		const current = new Map(snapshot.windows.map((window) => [window.id, window]));
		for (const [id, tracked] of session.windows) {
			const window = current.get(id);
			if (!window || !sameFrame(window.frame, tracked.applied ?? tracked.original)) {
				this.sessions.delete(displayId);
				return undefined;
			}
		}
		return session;
	}

	private async start(
		keyId: string,
		arrangement: Arrangement,
		display: Display,
		snapshot: Snapshot,
		previous: Session | undefined,
	): Promise<void> {
		const candidates = snapshot.windows.filter((window) => window.display === display.id);
		if (candidates.length === 0) throw new SetupError("There are no windows to arrange on this display.");

		const cellCount = arrangement.layout.cells.length;
		// Without rotation, or without extra windows, only the windows that fit in the layout take part.
		const everyone = arrangement.rotate && arrangement.includeExtra;
		const order = orderWindows(candidates, arrangement).slice(0, everyone ? undefined : cellCount);
		// With fewer windows than cells, empty slots rotate too, so every window visits every cell.
		const slots: (number | null)[] = [...order];
		while (arrangement.rotate && slots.length < cellCount) slots.push(null);
		const steps = arrangement.rotate ? slots.length : 1;

		// Keep the positions from before the first arrangement, so switching layouts still restores them.
		const windows = new Map(previous?.windows ?? []);
		for (const window of candidates) {
			if (order.includes(window.id) && !windows.has(window.id)) {
				windows.set(window.id, { pid: window.pid, original: window.frame });
			}
		}

		const session: Session = {
			displayId: display.id,
			keyId,
			signature: signatureOf(arrangement),
			order: slots,
			step: 0,
			steps,
			windows,
		};
		this.sessions.set(display.id, session);
		await this.show(session, arrangement, snapshot);
	}

	/** Places the windows for the session's current step. */
	private async show(session: Session, arrangement: Arrangement, snapshot: Snapshot): Promise<void> {
		const display = snapshot.displays.find((d) => d.id === session.displayId)!;
		const frames = cellFrames(arrangement.layout.cells, display.visible, arrangement.gap);
		const count = frames.length;
		const size = session.order.length;

		const placements: Placement[] = [];
		for (let cell = 0; cell < count; cell++) {
			if (cell >= size) break;
			const id = session.order[(session.step + cell) % size];
			if (id === null) continue;
			const tracked = session.windows.get(id)!;
			placements.push({ id, pid: tracked.pid, frame: frames[cell], raise: true });
		}

		// Keep focus on the window that had it, unless it rotated out of view.
		const visible = new Set(placements.map((placement) => placement.id));
		const focusId = snapshot.focusedId !== null && visible.has(snapshot.focusedId) ? snapshot.focusedId : placements[0]?.id;
		const focus = focusId !== undefined ? { id: focusId, pid: session.windows.get(focusId)!.pid } : undefined;

		const result = await this.windows.apply(placements, focus);
		for (const placement of placements) {
			session.windows.get(placement.id)!.applied = result.frames[String(placement.id)] ?? placement.frame;
		}
		// Windows that closed in the meantime leave the cycle.
		for (const id of result.missing) {
			session.windows.delete(id);
			session.order = session.order.map((other) => (other === id ? null : other));
		}
	}

	private async restore(session: Session, snapshot: Snapshot): Promise<void> {
		const open = new Set(snapshot.windows.map((window) => window.id));
		const placements: Placement[] = [];
		for (const [id, tracked] of session.windows) {
			if (open.has(id)) placements.push({ id, pid: tracked.pid, frame: tracked.original });
		}
		const focused = snapshot.focusedId !== null ? session.windows.get(snapshot.focusedId) : undefined;
		await this.windows.apply(placements, focused && snapshot.focusedId !== null ? { id: snapshot.focusedId, pid: focused.pid } : undefined);
		this.sessions.delete(session.displayId);
	}

	private changed(): void {
		for (const listener of this.listeners) listener();
	}
}

const NOT_ALLOWED_MESSAGE =
	"Allow Stream Deck to control your Mac in System Settings › Privacy & Security › Accessibility.";

/** The display a key works on. */
export function targetDisplay(snapshot: Snapshot, displayId: string): Display {
	const chosen = snapshot.displays.find((display) => display.id === displayId);
	if (chosen) return chosen;
	const front = snapshot.windows.find((window) => window.pid === snapshot.frontmostPid) ?? snapshot.windows[0];
	return snapshot.displays.find((display) => display.id === front?.display) ?? snapshot.displays[0];
}

/**
 * Lines windows up for the layout. Apps assigned to cells come first, in cell order,
 * followed by the other windows from front to back.
 */
export function orderWindows(candidates: AppWindow[], arrangement: Pick<Arrangement, "layout" | "apps">): number[] {
	const taken = new Set<number>();
	const order: number[] = [];
	arrangement.layout.cells.forEach((_, index) => {
		const bundleId = arrangement.apps[index];
		if (!bundleId) return;
		const window = candidates.find((candidate) => candidate.bundleId === bundleId && !taken.has(candidate.id));
		if (window) {
			taken.add(window.id);
			order.push(window.id);
		}
	});
	for (const window of candidates) if (!taken.has(window.id)) order.push(window.id);
	return order;
}

function signatureOf(arrangement: Arrangement): string {
	const { layout, apps, rotate, includeExtra, display, gap } = arrangement;
	return JSON.stringify([layout.id, layout.cells, apps, rotate, includeExtra, display, gap]);
}
