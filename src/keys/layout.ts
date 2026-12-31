import { KeyAction, type Key, type PanelRequest, SetupError, wrapTitle } from "../key";
import { layoutKeySvg, svgUrl, undoKeySvg } from "../icons";
import { Arranger, type Arrangement, targetDisplay } from "../layout/cycle";
import { BUILT_IN_LAYOUTS, customLayout, DEFAULT_LAYOUT_ID, findLayout, isGrid, MAX_CELLS } from "../layout/layouts";
import { LayoutStore } from "../layout/store";
import { NOT_ALLOWED, type WindowClient } from "../windows/client";

export type LayoutSettings = {
	layoutId?: string;
	/** Bundle identifiers by cell, as a JSON array. */
	apps?: string;
	rotate?: boolean;
	extras?: boolean;
	display?: string;
	gap?: number | string;
};

const DEFAULT_GAP = 8;

type Windows = Pick<WindowClient, "snapshot" | "promptAccess" | "openAccessibilitySettings">;

/** Redraws every visible key, for example after a layout is applied or undone. */
export class KeyRefresh {
	private readonly keys = new Map<string, () => Promise<void>>();

	add(id: string, redraw: () => Promise<void>): void {
		this.keys.set(id, redraw);
	}

	remove(id: string): void {
		this.keys.delete(id);
	}

	async all(): Promise<void> {
		await Promise.all([...this.keys.values()].map((redraw) => redraw().catch(() => undefined)));
	}
}

function parseApps(apps: string | undefined): string[] {
	try {
		const parsed = JSON.parse(apps || "[]");
		return Array.isArray(parsed) ? parsed.map((app) => (typeof app === "string" ? app : "")) : [];
	} catch {
		return [];
	}
}

/** Arranges windows in a layout, and rotates or restores them on later presses. */
export class LayoutKeys extends KeyAction<LayoutSettings> {
	constructor(
		private readonly windows: Windows,
		private readonly arranger: Arranger,
		private readonly store: LayoutStore,
		private readonly refresh: KeyRefresh,
		logError: (message: string) => void,
	) {
		super(logError);
		this.handlers = {
			getState: async (key) => this.panelState(await key.getSettings()),
			saveLayout: async (_key, request) => this.saveLayout(request),
			deleteLayout: async (_key, request) => {
				if (typeof request.id === "string") await this.store.remove(request.id);
				return { layouts: await this.store.list() };
			},
			requestAccess: async () => {
				await this.windows.promptAccess();
				await this.windows.openAccessibilitySettings();
				return {};
			},
		};
	}

	override async appear(key: Key<LayoutSettings>, settings: LayoutSettings): Promise<void> {
		this.refresh.add(key.id, async () => this.draw(key, await key.getSettings()));
		await this.draw(key, settings);
	}

	override disappear(id: string): void {
		this.refresh.remove(id);
	}

	/** Reads the key's settings into an arrangement. */
	async arrangement(settings: LayoutSettings): Promise<Arrangement> {
		const layout = findLayout(settings.layoutId, await this.store.list());
		const gap = Number(settings.gap ?? DEFAULT_GAP);
		return {
			layout,
			apps: parseApps(settings.apps),
			rotate: settings.rotate !== false,
			includeExtra: settings.extras !== false,
			display: settings.display ?? "",
			gap: Number.isFinite(gap) ? Math.min(Math.max(gap, 0), 64) : DEFAULT_GAP,
		};
	}

	protected override async draw(key: Key<LayoutSettings>, settings: LayoutSettings): Promise<void> {
		const arrangement = await this.arrangement(settings);
		let state = { active: false } as Awaited<ReturnType<Arranger["keyState"]>>;
		try {
			state = await this.arranger.keyState(key.id, arrangement);
		} catch (error) {
			this.logError(`Couldn't read the layout state: ${error instanceof Error ? error.message : String(error)}`);
		}
		const title = state.step ? `${state.step[0]}/${state.step[1]}` : arrangement.layout.title;
		const lines = state.step ? [title] : wrapTitle(title);
		await key.setImage(svgUrl(layoutKeySvg(arrangement.layout.cells, { tone: state.active ? "active" : "default", lines: lines.length })));
		await key.setTitle(lines.join("\n"));
	}

	protected override async run(key: Key<LayoutSettings>, settings: LayoutSettings): Promise<void> {
		await this.arranger.press(key.id, await this.arrangement(settings));
		await this.refresh.all();
	}

	private async panelState(settings: LayoutSettings) {
		const snapshot = await this.windows.snapshot();
		const custom = await this.store.list();
		const arrangement = await this.arrangement(settings);
		const display = snapshot.displays.length > 0 ? targetDisplay(snapshot, arrangement.display) : undefined;
		return {
			trusted: snapshot.trusted,
			layouts: [
				...BUILT_IN_LAYOUTS.map(({ id, title, cells }) => ({ id, title, cells, builtIn: true })),
				...custom.map((layout) => ({ ...customLayout(layout), grid: layout.grid })),
			],
			defaultLayoutId: DEFAULT_LAYOUT_ID,
			apps: snapshot.apps,
			displays: snapshot.displays.map(({ id, name }) => ({ id, name })),
			aspect: display ? display.visible.width / display.visible.height : 16 / 10,
			message: snapshot.trusted ? undefined : NOT_ALLOWED,
		};
	}

	private async saveLayout(request: PanelRequest) {
		const title = typeof request.title === "string" ? request.title.trim() : "";
		if (!title) throw new SetupError("Give the layout a name.");
		if (!isGrid(request.grid)) throw new SetupError(`A layout needs between 1 and ${MAX_CELLS} cells.`);
		const id = typeof request.id === "string" && request.id.startsWith("custom-") ? request.id : `custom-${Date.now().toString(36)}`;
		await this.store.save({ id, title: title.slice(0, 40), grid: request.grid });
		return { id, layouts: await this.store.list() };
	}
}

/** Puts windows back where they were before a layout moved them. */
export class UndoLayoutKeys extends KeyAction<Record<string, never>> {
	constructor(
		private readonly arranger: Arranger,
		private readonly refresh: KeyRefresh,
		logError: (message: string) => void,
	) {
		super(logError);
	}

	override async appear(key: Key<Record<string, never>>, settings: Record<string, never>): Promise<void> {
		this.refresh.add(key.id, async () => this.draw(key, settings));
		await this.draw(key, settings);
	}

	override disappear(id: string): void {
		this.refresh.remove(id);
	}

	protected override async draw(key: Key<Record<string, never>>, _settings?: Record<string, never>): Promise<void> {
		let available = false;
		try {
			available = await this.arranger.canUndo();
		} catch (error) {
			this.logError(`Couldn't read the layout state: ${error instanceof Error ? error.message : String(error)}`);
		}
		await key.setImage(svgUrl(undoKeySvg({ tone: available ? "default" : "idle" })));
		await key.setTitle("Undo\nLayout");
	}

	protected override async run(): Promise<void> {
		if (!(await this.arranger.undo())) throw new SetupError("There is nothing to undo.");
		await this.refresh.all();
	}
}
