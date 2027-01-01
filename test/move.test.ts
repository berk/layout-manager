import assert from "node:assert/strict";
import { test } from "node:test";
import type { Key } from "../src/key";
import { KeyRefresh } from "../src/keys/layout";
import { MoveWindowKeys, type MoveSettings } from "../src/keys/move";
import { Arranger } from "../src/layout/cycle";
import { Mover } from "../src/layout/mover";
import { centeredFrame, findPlacement, PLACEMENTS, placementFrames } from "../src/layout/placements";
import { WindowClient } from "../src/windows/client";
import { FakeWindows, frame } from "./fake-windows";

function fakeKey<S extends object>(settings: S) {
	const key = {
		id: "move",
		settings,
		title: "",
		image: "",
		alerts: 0,
		async getSettings() {
			return key.settings;
		},
		async setSettings(next: S) {
			key.settings = next;
		},
		async setTitle(title = "") {
			key.title = title;
		},
		async setImage(image = "") {
			key.image = image;
		},
		async showAlert() {
			key.alerts++;
		},
		async showOk() {},
	};
	return key satisfies Key<S> & Record<string, unknown>;
}

function setup(count = 2) {
	const fake = new FakeWindows(
		Array.from({ length: count }, (_, i) => ({
			id: i + 1,
			pid: 100 + i,
			app: `App ${i + 1}`,
			bundleId: `app.${i + 1}`,
			frame: frame(10 * i, 30 + 10 * i),
		})),
	);
	const client = new WindowClient(fake);
	const arranger = new Arranger(client);
	const mover = new Mover(client, arranger);
	const refresh = new KeyRefresh();
	const errors: string[] = [];
	const keys = new MoveWindowKeys(client, mover, refresh, (message) => errors.push(message));
	return { fake, mover, keys, errors };
}

const visible = { x: 0, y: 20, width: 1000, height: 780 };

test("standard placements cover halves, quarters, arrange, fill, center, and restore", () => {
	assert.deepEqual(
		PLACEMENTS.map((placement) => placement.id),
		[
			"fill",
			"center",
			"left",
			"right",
			"top",
			"bottom",
			"top-left",
			"top-right",
			"bottom-left",
			"bottom-right",
			"left-right",
			"right-left",
			"top-bottom",
			"bottom-top",
			"quarters",
			"left-quarters",
			"right-quarters",
			"top-quarters",
			"bottom-quarters",
			"previous",
		],
	);
	assert.equal(findPlacement("missing").id, "left");
});

test("halves and quarters tile the visible area", () => {
	assert.deepEqual(placementFrames(findPlacement("left"), visible, 0)[0], { x: 0, y: 20, width: 500, height: 780 });
	assert.deepEqual(placementFrames(findPlacement("bottom-right"), visible, 0)[0], { x: 500, y: 410, width: 500, height: 390 });
	assert.deepEqual(centeredFrame(frame(0, 0, 300, 200), visible), { x: 350, y: 310, width: 300, height: 200 });
});

test("a Move Window key tiles the front window and can restore it", async () => {
	const { fake, keys } = setup();
	const key = fakeKey<MoveSettings>({ placementId: "left", gap: 0 });
	const original = { ...fake.window(1).frame };
	await keys.appear(key, key.settings);
	assert.equal(key.title, "Left");

	await keys.press(key, key.settings);
	assert.deepEqual(fake.window(1).frame, frame(0, 20, 500, 780));
	assert.deepEqual(fake.window(2).frame, frame(10, 40));
	await keys.appear(key, key.settings);
	assert.ok(key.image.includes("data:image/svg+xml"));

	await keys.press(key, { placementId: "previous" });
	assert.deepEqual(fake.window(1).frame, original);
});

test("quarters, fill, and center move only the front window", async () => {
	const { fake, mover } = setup();
	await mover.move({ placementId: "top-right", display: "", gap: 0 });
	assert.deepEqual(fake.window(1).frame, frame(500, 20, 500, 390));

	await mover.move({ placementId: "fill", display: "", gap: 0 });
	assert.deepEqual(fake.window(1).frame, frame(0, 20, 1000, 780));

	fake.window(1).frame = frame(40, 40, 300, 200);
	await mover.move({ placementId: "center", display: "", gap: 0 });
	assert.deepEqual(fake.window(1).frame, frame(350, 310, 300, 200));
});

test("Arrange places the front windows in the chosen order", async () => {
	const { fake, mover } = setup(4);
	await mover.move({ placementId: "right-left", display: "", gap: 0 });
	assert.deepEqual(fake.window(1).frame, frame(500, 20, 500, 780));
	assert.deepEqual(fake.window(2).frame, frame(0, 20, 500, 780));

	await mover.move({ placementId: "quarters", display: "", gap: 0 });
	assert.deepEqual(fake.window(1).frame, frame(0, 20, 500, 390));
	assert.deepEqual(fake.window(2).frame, frame(500, 20, 500, 390));
	assert.deepEqual(fake.window(3).frame, frame(0, 410, 500, 390));
	assert.deepEqual(fake.window(4).frame, frame(500, 410, 500, 390));

	await mover.move({ placementId: "left-quarters", display: "", gap: 0 });
	assert.deepEqual(fake.window(1).frame, frame(0, 20, 500, 780));
	assert.deepEqual(fake.window(2).frame, frame(500, 20, 500, 390));
	assert.deepEqual(fake.window(3).frame, frame(500, 410, 500, 390));
});

test("Previous Size restores the frame from before the first move", async () => {
	const { fake, mover } = setup(1);
	const original = { ...fake.window(1).frame };
	await mover.move({ placementId: "left", display: "", gap: 0 });
	await mover.move({ placementId: "right", display: "", gap: 0 });
	assert.equal(await mover.canRestore(), true);
	await mover.move({ placementId: "previous", display: "", gap: 0 });
	assert.deepEqual(fake.window(1).frame, original);
	assert.equal(await mover.canRestore(), false);
	await assert.rejects(mover.move({ placementId: "previous", display: "", gap: 0 }), /nothing to restore/);
});

test("a chosen display receives the front window", async () => {
	const { fake, mover } = setup(2);
	await mover.move({ placementId: "left", display: "side", gap: 0 });
	assert.deepEqual(fake.window(1).frame, frame(1000, 0, 300, 600));
});

test("the settings panel lists every placement", async () => {
	const { keys } = setup();
	const key = fakeKey<MoveSettings>({});
	const state = await keys.request(key, { event: "getState" });
	assert.equal(state?.trusted, true);
	assert.equal((state?.placements as unknown[]).length, PLACEMENTS.length);
	assert.equal(state?.defaultPlacementId, "left");
});

test("moving without Accessibility access or a window shows a message", async () => {
	const denied = setup();
	denied.fake.trusted = false;
	await assert.rejects(denied.mover.move({ placementId: "left", display: "", gap: 0 }), /Accessibility/);

	const empty = setup(0);
	await assert.rejects(empty.mover.move({ placementId: "left", display: "", gap: 0 }), /no window/);
});
