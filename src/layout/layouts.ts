import type { Frame } from "../windows/client";

/** A rectangle inside the screen, in fractions from 0 to 1. */
export type Cell = { x: number; y: number; width: number; height: number };

export type Layout = {
	id: string;
	title: string;
	cells: Cell[];
	builtIn: boolean;
};

/** A node in a custom layout: either a cell or a split into columns or rows. */
export type Grid =
	| { kind: "cell" }
	| { kind: "columns" | "rows"; children: { share: number; grid: Grid }[] };

export type CustomLayout = { id: string; title: string; grid: Grid };

const cell = (x: number, y: number, width: number, height: number): Cell => ({ x, y, width, height });

export const BUILT_IN_LAYOUTS: Layout[] = [
	{ id: "two-columns", title: "Two columns", cells: [cell(0, 0, 0.5, 1), cell(0.5, 0, 0.5, 1)] },
	{ id: "two-rows", title: "Two rows", cells: [cell(0, 0, 1, 0.5), cell(0, 0.5, 1, 0.5)] },
	{
		id: "four-quarters",
		title: "Four quarters",
		cells: [cell(0, 0, 0.5, 0.5), cell(0.5, 0, 0.5, 0.5), cell(0, 0.5, 0.5, 0.5), cell(0.5, 0.5, 0.5, 0.5)],
	},
	{
		id: "three-columns",
		title: "Three columns",
		cells: [cell(0, 0, 1 / 3, 1), cell(1 / 3, 0, 1 / 3, 1), cell(2 / 3, 0, 1 / 3, 1)],
	},
	{
		id: "three-rows",
		title: "Three rows",
		cells: [cell(0, 0, 1, 1 / 3), cell(0, 1 / 3, 1, 1 / 3), cell(0, 2 / 3, 1, 1 / 3)],
	},
	{
		id: "left-stack",
		title: "Left stack",
		cells: [cell(0, 0, 0.5, 1), cell(0.5, 0, 0.5, 0.5), cell(0.5, 0.5, 0.5, 0.5)],
	},
	{
		id: "right-stack",
		title: "Right stack",
		cells: [cell(0, 0, 0.5, 0.5), cell(0, 0.5, 0.5, 0.5), cell(0.5, 0, 0.5, 1)],
	},
	{
		id: "top-stack",
		title: "Top stack",
		cells: [cell(0, 0, 1, 0.5), cell(0, 0.5, 0.5, 0.5), cell(0.5, 0.5, 0.5, 0.5)],
	},
	{
		id: "bottom-stack",
		title: "Bottom stack",
		cells: [cell(0, 0, 0.5, 0.5), cell(0.5, 0, 0.5, 0.5), cell(0, 0.5, 1, 0.5)],
	},
	{ id: "wide-left", title: "70 / 30", cells: [cell(0, 0, 0.7, 1), cell(0.7, 0, 0.3, 1)] },
	{ id: "wide-right", title: "30 / 70", cells: [cell(0, 0, 0.3, 1), cell(0.3, 0, 0.7, 1)] },
	{ id: "full-screen", title: "Full screen", cells: [cell(0, 0, 1, 1)] },
].map((layout) => ({ ...layout, builtIn: true }));

export const DEFAULT_LAYOUT_ID = "two-columns";

/** The most cells a custom layout can have, which keeps keys and settings readable. */
export const MAX_CELLS = 9;

/** Turns a custom layout's grid into numbered cells, in reading order. */
export function cellsOf(grid: Grid, area: Cell = { x: 0, y: 0, width: 1, height: 1 }): Cell[] {
	if (grid.kind === "cell") return [area];
	const total = grid.children.reduce((sum, child) => sum + child.share, 0) || 1;
	const cells: Cell[] = [];
	let offset = 0;
	for (const child of grid.children) {
		const fraction = child.share / total;
		const part =
			grid.kind === "columns"
				? { x: area.x + offset * area.width, y: area.y, width: fraction * area.width, height: area.height }
				: { x: area.x, y: area.y + offset * area.height, width: area.width, height: fraction * area.height };
		cells.push(...cellsOf(child.grid, part));
		offset += fraction;
	}
	return cells;
}

/** Checks that a value saved by the settings panel is a usable grid. */
export function isGrid(value: unknown, depth = 0): value is Grid {
	if (!value || typeof value !== "object" || depth > 4) return false;
	const grid = value as Grid;
	if (grid.kind === "cell") return true;
	if (grid.kind !== "columns" && grid.kind !== "rows") return false;
	return (
		Array.isArray(grid.children) &&
		grid.children.length >= 2 &&
		grid.children.every(
			(child) => child && typeof child.share === "number" && child.share > 0 && isGrid(child.grid, depth + 1),
		) &&
		cellsOf(grid).length <= MAX_CELLS
	);
}

export function customLayout(custom: CustomLayout): Layout {
	return { id: custom.id, title: custom.title, cells: cellsOf(custom.grid), builtIn: false };
}

/** Finds a layout by id, falling back to the default layout. */
export function findLayout(id: string | undefined, custom: CustomLayout[]): Layout {
	const found = BUILT_IN_LAYOUTS.find((layout) => layout.id === id) ?? custom.map(customLayout).find((l) => l.id === id);
	return found ?? BUILT_IN_LAYOUTS.find((layout) => layout.id === DEFAULT_LAYOUT_ID)!;
}

const round = (value: number) => Math.round(value);

/**
 * Places each cell inside a display's usable area.
 * `gap` is the space between windows and around the edges, in points.
 */
export function cellFrames(cells: Cell[], area: Frame, gap: number): Frame[] {
	return cells.map((cell) => {
		const left = area.x + cell.x * area.width + (cell.x < 0.001 ? gap : gap / 2);
		const top = area.y + cell.y * area.height + (cell.y < 0.001 ? gap : gap / 2);
		const rightEdge = cell.x + cell.width;
		const bottomEdge = cell.y + cell.height;
		const right = area.x + rightEdge * area.width - (rightEdge > 0.999 ? gap : gap / 2);
		const bottom = area.y + bottomEdge * area.height - (bottomEdge > 0.999 ? gap : gap / 2);
		return {
			x: round(left),
			y: round(top),
			width: Math.max(1, round(right) - round(left)),
			height: Math.max(1, round(bottom) - round(top)),
		};
	});
}
