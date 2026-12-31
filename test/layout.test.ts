import assert from "node:assert/strict";
import { test } from "node:test";
import { Arranger, type Arrangement, orderWindows } from "../src/layout/cycle";
import { BUILT_IN_LAYOUTS, cellFrames, cellsOf, findLayout, isGrid } from "../src/layout/layouts";
import { LayoutStore } from "../src/layout/store";
import { WindowClient } from "../src/windows/client";
import { FakeWindows, frame } from "./fake-windows";

const layout = (id: string) => BUILT_IN_LAYOUTS.find((item) => item.id === id)!;

function setup(count: number, overrides: Partial<Arrangement> = {}) {
	const fake = new FakeWindows(
		Array.from({ length: count }, (_, i) => ({
			id: i + 1,
			pid: 100 + i,
			app: `App ${i + 1}`,
			bundleId: `app.${i + 1}`,
			frame: frame(10 * i, 30 + 10 * i),
		})),
	);
	const arranger = new Arranger(new WindowClient(fake));
	const arrangement: Arrangement = {
		layout: layout("two-columns"),
		apps: [],
		rotate: true,
		includeExtra: true,
		display: "",
		gap: 0,
		...overrides,
	};
	const positions = () => fake.windows.map((w) => `${w.frame.x},${w.frame.y},${w.frame.width}`);
	return { fake, arranger, arrangement, positions };
}

test("built-in layouts tile the screen without gaps or overlaps", () => {
	for (const item of BUILT_IN_LAYOUTS) {
		const area = item.cells.reduce((sum, cell) => sum + cell.width * cell.height, 0);
		assert.ok(Math.abs(area - 1) < 1e-9, item.title);
	}
});

test("cell frames leave the gap around and between windows", () => {
	const frames = cellFrames(layout("two-columns").cells, { x: 0, y: 20, width: 1000, height: 780 }, 10);
	assert.deepEqual(frames[0], { x: 10, y: 30, width: 485, height: 760 });
	assert.deepEqual(frames[1], { x: 505, y: 30, width: 485, height: 760 });
});

test("custom grids split into cells in reading order", () => {
	const grid = {
		kind: "columns" as const,
		children: [
			{ share: 3, grid: { kind: "cell" as const } },
			{
				share: 1,
				grid: { kind: "rows" as const, children: [{ share: 1, grid: { kind: "cell" as const } }, { share: 1, grid: { kind: "cell" as const } }] },
			},
		],
	};
	assert.ok(isGrid(grid));
	assert.deepEqual(cellsOf(grid), [
		{ x: 0, y: 0, width: 0.75, height: 1 },
		{ x: 0.75, y: 0, width: 0.25, height: 0.5 },
		{ x: 0.75, y: 0.5, width: 0.25, height: 0.5 },
	]);
	assert.ok(!isGrid({ kind: "columns", children: [{ share: 1, grid: { kind: "cell" } }] }));
});

test("assigned apps go first, then the other windows from front to back", () => {
	const windows = [
		{ id: 1, pid: 1, app: "A", bundleId: "a", title: "", frame: frame(0, 0), display: "main" },
		{ id: 2, pid: 2, app: "B", bundleId: "b", title: "", frame: frame(0, 0), display: "main" },
		{ id: 3, pid: 3, app: "C", bundleId: "c", title: "", frame: frame(0, 0), display: "main" },
	];
	assert.deepEqual(orderWindows(windows, { layout: layout("two-columns"), apps: ["", "c"] }), [3, 1, 2]);
	assert.deepEqual(orderWindows(windows, { layout: layout("two-columns"), apps: ["missing"] }), [1, 2, 3]);
});

test("two windows swap on the second press and return on the third", async () => {
	const { fake, arranger, arrangement, positions } = setup(2);
	const original = positions();

	await arranger.press("key", arrangement);
	assert.deepEqual(positions(), ["0,20,500", "500,20,500"]);
	assert.deepEqual(await arranger.keyState("key", arrangement), { active: true, step: [1, 2] });

	await arranger.press("key", arrangement);
	assert.deepEqual(positions(), ["500,20,500", "0,20,500"]);

	await arranger.press("key", arrangement);
	assert.deepEqual(positions(), original);
	assert.equal(await arranger.canUndo(), false);
	assert.equal(fake.focusedId, 1);
});

test("extra windows each get a turn, then everything returns", async () => {
	const { arranger, arrangement, positions } = setup(4);
	const original = positions();
	const left = (p: string[]) => p.map((entry) => entry.split(",")[0]);

	await arranger.press("key", arrangement);
	assert.deepEqual(left(positions()).slice(0, 2), ["0", "500"]);
	await arranger.press("key", arrangement);
	// Window 1 stepped out, 2 moved left, and 3 came in on the right.
	assert.deepEqual(positions().slice(1, 3), ["0,20,500", "500,20,500"]);
	await arranger.press("key", arrangement);
	assert.deepEqual(positions().slice(2, 4), ["0,20,500", "500,20,500"]);
	await arranger.press("key", arrangement);
	assert.deepEqual([positions()[3], positions()[0]], ["0,20,500", "500,20,500"]);
	assert.deepEqual(await arranger.keyState("key", arrangement), { active: true, step: [4, 4] });

	await arranger.press("key", arrangement);
	assert.deepEqual(positions(), original);
});

test("with extra windows left out, only the placed windows rotate", async () => {
	const { arranger, arrangement, positions } = setup(3, { includeExtra: false });
	const third = positions()[2];
	await arranger.press("key", arrangement);
	await arranger.press("key", arrangement);
	assert.deepEqual(positions().slice(0, 2), ["500,20,500", "0,20,500"]);
	assert.equal(positions()[2], third);
	await arranger.press("key", arrangement);
	assert.equal((await arranger.keyState("key", arrangement)).active, false);
});

test("with rotation off, the second press restores the windows", async () => {
	const { arranger, arrangement, positions } = setup(2, { rotate: false });
	const original = positions();
	await arranger.press("key", arrangement);
	assert.deepEqual(await arranger.keyState("key", arrangement), { active: true, step: undefined });
	await arranger.press("key", arrangement);
	assert.deepEqual(positions(), original);
});

test("a single window visits every cell", async () => {
	const { arranger, arrangement, positions } = setup(1);
	await arranger.press("key", arrangement);
	assert.deepEqual(positions(), ["0,20,500"]);
	await arranger.press("key", arrangement);
	assert.deepEqual(positions(), ["500,20,500"]);
	await arranger.press("key", arrangement);
	assert.deepEqual(positions(), ["0,30,300"]);
});

test("moving a window by hand starts a fresh cycle", async () => {
	const { fake, arranger, arrangement } = setup(2);
	await arranger.press("key", arrangement);
	fake.window(1).frame = frame(40, 40);
	assert.equal((await arranger.keyState("key", arrangement)).active, false);
	await arranger.press("key", arrangement);
	assert.deepEqual(fake.window(1).frame, frame(0, 20, 500, 780));
	// The fresh cycle remembers the hand-moved position as the new original.
	await arranger.press("key", arrangement);
	await arranger.press("key", arrangement);
	assert.deepEqual(fake.window(1).frame, frame(40, 40));
});

test("switching layouts keeps the positions from before the first arrangement", async () => {
	const { arranger, arrangement, positions } = setup(2);
	const original = positions();
	await arranger.press("a", arrangement);
	await arranger.press("b", { ...arrangement, layout: layout("two-rows") });
	assert.deepEqual(positions(), ["0,20,1000", "0,410,1000"]);
	assert.equal((await arranger.keyState("a", arrangement)).active, false);
	assert.equal(await arranger.undo(), true);
	assert.deepEqual(positions(), original);
	assert.equal(await arranger.undo(), false);
});

test("windows that refuse to shrink still count as arranged", async () => {
	const { fake, arranger, arrangement } = setup(2);
	fake.minWidth = 600;
	await arranger.press("key", arrangement);
	assert.deepEqual(await arranger.keyState("key", arrangement), { active: true, step: [1, 2] });
});

test("only windows on the chosen display are arranged", async () => {
	const { fake, arranger, arrangement } = setup(3);
	fake.window(3).display = "side";
	const third = fake.window(3).frame;
	await arranger.press("key", { ...arrangement, display: "main" });
	assert.deepEqual(fake.window(3).frame, third);
	// An unknown display falls back to the one with the front window.
	await arranger.press("other", { ...arrangement, display: "nowhere", rotate: false });
	assert.deepEqual(fake.window(3).frame, third);
});

test("pressing without Accessibility access explains what to allow", async () => {
	const { fake, arranger, arrangement } = setup(2);
	fake.trusted = false;
	await assert.rejects(arranger.press("key", arrangement), /Accessibility/);
});

test("pressing with no windows shows a message", async () => {
	const { arranger, arrangement } = setup(0);
	await assert.rejects(arranger.press("key", arrangement), /no windows/);
});

test("custom layouts are saved, validated, and removed", async () => {
	let saved: Record<string, unknown> = {};
	const store = new LayoutStore({ read: async () => saved, write: async (settings) => void (saved = settings) });
	const grid = { kind: "rows" as const, children: [{ share: 1, grid: { kind: "cell" as const } }, { share: 2, grid: { kind: "cell" as const } }] };
	await store.save({ id: "custom-1", title: "Mine", grid });
	await store.save({ id: "custom-1", title: "Renamed", grid });
	saved = { ...saved, layouts: [...(saved.layouts as unknown[]), { id: "bad", title: "Bad", grid: { kind: "nope" } }] };

	const layouts = await store.list();
	assert.deepEqual(layouts.map((item) => item.title), ["Renamed"]);
	assert.equal(findLayout("custom-1", layouts).cells.length, 2);
	assert.equal(findLayout("gone", layouts).id, "two-columns");

	await store.remove("custom-1");
	assert.deepEqual(await store.list(), []);
});
