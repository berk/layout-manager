import { KeyAction, type Key, wrapTitle } from "../key";
import { moveKeySvg, svgUrl } from "../icons";
import { targetDisplay } from "../layout/cycle";
import { Mover, type MoveRequest } from "../layout/mover";
import { DEFAULT_PLACEMENT_ID, findPlacement, PLACEMENTS } from "../layout/placements";
import { NOT_ALLOWED, type WindowClient } from "../windows/client";
import { KeyRefresh } from "./layout";

export type MoveSettings = {
	placementId?: string;
	display?: string;
	gap?: number | string;
};

const DEFAULT_GAP = 0;

type Windows = Pick<WindowClient, "snapshot" | "promptAccess" | "openAccessibilitySettings">;

/** Moves or arranges windows with the standard macOS placements. */
export class MoveWindowKeys extends KeyAction<MoveSettings> {
	constructor(
		private readonly windows: Windows,
		private readonly mover: Mover,
		private readonly refresh: KeyRefresh,
		logError: (message: string) => void,
	) {
		super(logError);
		this.handlers = {
			getState: async (key) => this.panelState(await key.getSettings()),
			requestAccess: async () => {
				await this.windows.promptAccess();
				await this.windows.openAccessibilitySettings();
				return {};
			},
		};
	}

	override async appear(key: Key<MoveSettings>, settings: MoveSettings): Promise<void> {
		this.refresh.add(key.id, async () => this.draw(key, await key.getSettings()));
		await this.draw(key, settings);
	}

	override disappear(id: string): void {
		this.refresh.remove(id);
	}

	requestOf(settings: MoveSettings): MoveRequest {
		const gap = Number(settings.gap ?? DEFAULT_GAP);
		return {
			placementId: findPlacement(settings.placementId).id,
			display: settings.display ?? "",
			gap: Number.isFinite(gap) ? Math.min(Math.max(gap, 0), 64) : DEFAULT_GAP,
		};
	}

	protected override async draw(key: Key<MoveSettings>, settings: MoveSettings): Promise<void> {
		const placement = findPlacement(settings.placementId);
		const request = this.requestOf(settings);
		let tone: "default" | "active" | "idle" = "default";
		try {
			if (placement.kind === "previous") tone = (await this.mover.canRestore()) ? "default" : "idle";
			else if (await this.mover.isActive(request)) tone = "active";
		} catch (error) {
			this.logError(`Couldn't read the window state: ${error instanceof Error ? error.message : String(error)}`);
		}
		const lines = wrapTitle(placement.title);
		await key.setImage(svgUrl(moveKeySvg(placement, { tone, lines: lines.length })));
		await key.setTitle(lines.join("\n"));
	}

	protected override async run(key: Key<MoveSettings>, settings: MoveSettings): Promise<void> {
		await this.mover.move(this.requestOf(settings));
		await this.refresh.all();
	}

	private async panelState(settings: MoveSettings) {
		const snapshot = await this.windows.snapshot();
		const request = this.requestOf(settings);
		const display = snapshot.displays.length > 0 ? targetDisplay(snapshot, request.display) : undefined;
		return {
			trusted: snapshot.trusted,
			placements: PLACEMENTS.map(({ id, title, group, kind, cells }) => ({ id, title, group, kind, cells })),
			defaultPlacementId: DEFAULT_PLACEMENT_ID,
			displays: snapshot.displays.map(({ id, name }) => ({ id, name })),
			aspect: display ? display.visible.width / display.visible.height : 16 / 10,
			message: snapshot.trusted ? undefined : NOT_ALLOWED,
		};
	}
}
