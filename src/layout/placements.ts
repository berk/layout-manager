import type { Frame } from "../windows/client";
import { type Cell, cellFrames } from "./layouts";

export type PlacementKind = "tile" | "arrange" | "fill" | "center" | "previous";

export type PlacementOption = {
	id: string;
	title: string;
	group: string;
	kind: PlacementKind;
	/** Target cells, in the order windows are placed. Empty for Center and Previous Size. */
	cells: Cell[];
};

const cell = (x: number, y: number, width: number, height: number): Cell => ({ x, y, width, height });

const HALF = {
	left: cell(0, 0, 0.5, 1),
	right: cell(0.5, 0, 0.5, 1),
	top: cell(0, 0, 1, 0.5),
	bottom: cell(0, 0.5, 1, 0.5),
};

const QUARTER = {
	topLeft: cell(0, 0, 0.5, 0.5),
	topRight: cell(0.5, 0, 0.5, 0.5),
	bottomLeft: cell(0, 0.5, 0.5, 0.5),
	bottomRight: cell(0.5, 0.5, 0.5, 0.5),
};

/** The placements macOS offers in Window › Move & Resize, plus Fill and Center. */
export const PLACEMENTS: PlacementOption[] = [
	{ id: "fill", title: "Fill", group: "Size", kind: "fill", cells: [cell(0, 0, 1, 1)] },
	{ id: "center", title: "Center", group: "Size", kind: "center", cells: [] },
	{ id: "left", title: "Left", group: "Halves", kind: "tile", cells: [HALF.left] },
	{ id: "right", title: "Right", group: "Halves", kind: "tile", cells: [HALF.right] },
	{ id: "top", title: "Top", group: "Halves", kind: "tile", cells: [HALF.top] },
	{ id: "bottom", title: "Bottom", group: "Halves", kind: "tile", cells: [HALF.bottom] },
	{ id: "top-left", title: "Top Left", group: "Quarters", kind: "tile", cells: [QUARTER.topLeft] },
	{ id: "top-right", title: "Top Right", group: "Quarters", kind: "tile", cells: [QUARTER.topRight] },
	{ id: "bottom-left", title: "Bottom Left", group: "Quarters", kind: "tile", cells: [QUARTER.bottomLeft] },
	{ id: "bottom-right", title: "Bottom Right", group: "Quarters", kind: "tile", cells: [QUARTER.bottomRight] },
	{ id: "left-right", title: "Left & Right", group: "Arrange", kind: "arrange", cells: [HALF.left, HALF.right] },
	{ id: "right-left", title: "Right & Left", group: "Arrange", kind: "arrange", cells: [HALF.right, HALF.left] },
	{ id: "top-bottom", title: "Top & Bottom", group: "Arrange", kind: "arrange", cells: [HALF.top, HALF.bottom] },
	{ id: "bottom-top", title: "Bottom & Top", group: "Arrange", kind: "arrange", cells: [HALF.bottom, HALF.top] },
	{
		id: "quarters",
		title: "Quarters",
		group: "Arrange",
		kind: "arrange",
		cells: [QUARTER.topLeft, QUARTER.topRight, QUARTER.bottomLeft, QUARTER.bottomRight],
	},
	{ id: "left-quarters", title: "Left & Quarters", group: "Arrange", kind: "arrange", cells: [HALF.left, QUARTER.topRight, QUARTER.bottomRight] },
	{ id: "right-quarters", title: "Right & Quarters", group: "Arrange", kind: "arrange", cells: [HALF.right, QUARTER.topLeft, QUARTER.bottomLeft] },
	{ id: "top-quarters", title: "Top & Quarters", group: "Arrange", kind: "arrange", cells: [HALF.top, QUARTER.bottomLeft, QUARTER.bottomRight] },
	{
		id: "bottom-quarters",
		title: "Bottom & Quarters",
		group: "Arrange",
		kind: "arrange",
		cells: [HALF.bottom, QUARTER.topLeft, QUARTER.topRight],
	},
	{ id: "previous", title: "Previous Size", group: "Restore", kind: "previous", cells: [] },
];

export const DEFAULT_PLACEMENT_ID = "left";

export function findPlacement(id: string | undefined): PlacementOption {
	return PLACEMENTS.find((placement) => placement.id === id) ?? PLACEMENTS.find((placement) => placement.id === DEFAULT_PLACEMENT_ID)!;
}

/** Frames for a placement's cells, using the same gap rules as layouts. */
export function placementFrames(placement: PlacementOption, area: Frame, gap: number): Frame[] {
	return cellFrames(placement.cells, area, gap);
}

/** Centers a window on a display without changing its size. */
export function centeredFrame(window: Frame, area: Frame): Frame {
	return {
		x: Math.round(area.x + (area.width - window.width) / 2),
		y: Math.round(area.y + (area.height - window.height) / 2),
		width: window.width,
		height: window.height,
	};
}
