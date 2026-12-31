import assert from "node:assert/strict";
import { test } from "node:test";
import type { Key } from "../src/key";
import { KeyRefresh, LayoutKeys, type LayoutSettings, UndoLayoutKeys } from "../src/keys/layout";
import { Arranger } from "../src/layout/cycle";
import { LayoutStore } from "../src/layout/store";
import { WindowClient } from "../src/windows/client";
import { FakeWindows, frame } from "./fake-windows";

function fakeKey<S extends object>(settings: S) {
	const key = {
		id: "key",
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

function setup() {
	const fake = new FakeWindows([
		{ id: 1, pid: 11, app: "Grok Bot", bundleId: "com.grok.bot", frame: frame(0, 0) },
		{ id: 2, pid: 12, app: "Grok Build", bundleId: "com.grok.build", frame: frame(50, 50) },
	]);
	const client = new WindowClient(fake);
	const arranger = new Arranger(client);
	let global: Record<string, unknown> = {};
	const store = new LayoutStore({ read: async () => global, write: async (settings) => void (global = settings) });
	const refresh = new KeyRefresh();
	const errors: string[] = [];
	const keys = new LayoutKeys(client, arranger, store, refresh, (message) => errors.push(message));
	const undo = new UndoLayoutKeys(arranger, refresh, (message) => errors.push(message));
	return { fake, keys, undo, errors };
}

test("a Layout key arranges, rotates, and restores with default settings", async () => {
	const { fake, keys } = setup();
	const key = fakeKey<LayoutSettings>({ gap: 0 });
	await keys.appear(key, key.settings);
	assert.equal(key.title, "Two columns");

	await keys.press(key, key.settings);
	assert.equal(key.title, "1/2");
	assert.deepEqual(fake.window(2).frame, frame(500, 20, 500, 780));

	await keys.press(key, key.settings);
	assert.equal(key.title, "2/2");
	assert.deepEqual(fake.window(2).frame, frame(0, 20, 500, 780));

	await keys.press(key, key.settings);
	assert.equal(key.title, "Two columns");
	assert.deepEqual(fake.window(2).frame, frame(50, 50));
});

test("turning rotation off makes the key a simple toggle", async () => {
	const { fake, keys } = setup();
	const key = fakeKey<LayoutSettings>({ layoutId: "two-rows", rotate: false, gap: 10 });
	await keys.press(key, key.settings);
	assert.deepEqual(fake.window(1).frame, frame(10, 30, 980, 375));
	await keys.appear(key, key.settings);
	assert.equal(key.title, "Two rows");
	await keys.press(key, key.settings);
	assert.deepEqual(fake.window(1).frame, frame(0, 0));
});

test("Undo Layout puts windows back and warns when there is nothing to undo", async () => {
	const { fake, keys, undo } = setup();
	const layoutKey = fakeKey<LayoutSettings>({ gap: 0 });
	const undoKey = fakeKey<Record<string, never>>({});
	await undo.appear(undoKey, {});
	const idleImage = undoKey.image;

	await keys.press(layoutKey, layoutKey.settings);
	await undo.appear(undoKey, {});
	assert.notEqual(undoKey.image, idleImage);

	await undo.press(undoKey, {});
	assert.deepEqual(fake.window(1).frame, frame(0, 0));
	assert.equal(undoKey.alerts, 0);

	await undo.press(undoKey, {});
	assert.equal(undoKey.alerts, 1);
});

test("the settings panel loads layouts, saves custom ones, and rejects bad grids", async () => {
	const { keys } = setup();
	const key = fakeKey<LayoutSettings>({ gap: 0 });

	const state = await keys.request(key, { event: "getState" });
	assert.equal(state?.trusted, true);
	assert.ok((state?.layouts as unknown[]).length >= 12);
	assert.deepEqual(state?.apps, [
		{ bundleId: "com.grok.bot", name: "Grok Bot" },
		{ bundleId: "com.grok.build", name: "Grok Build" },
	]);

	const grid = { kind: "columns", children: [{ share: 2, grid: { kind: "cell" } }, { share: 1, grid: { kind: "cell" } }] };
	const saved = await keys.request(key, { event: "saveLayout", title: "Wide left", grid });
	assert.equal(saved?.error, undefined);
	const id = saved?.id as string;

	await keys.settingsChanged(key, { layoutId: id });
	assert.equal(key.title, "Wide left");
	const arrangement = await keys.arrangement({ layoutId: id, apps: '["com.grok.build"]', gap: "12" });
	assert.deepEqual(arrangement.apps, ["com.grok.build"]);
	assert.equal(arrangement.gap, 12);
	assert.equal(arrangement.layout.cells[0].width, 2 / 3);

	const rejected = await keys.request(key, { event: "saveLayout", title: "", grid });
	assert.match(rejected?.error ?? "", /name/);
	const badGrid = await keys.request(key, { event: "saveLayout", title: "Bad", grid: { kind: "spiral" } });
	assert.match(badGrid?.error ?? "", /cells/);

	const deleted = await keys.request(key, { event: "deleteLayout", id });
	assert.deepEqual(deleted?.layouts, []);
});

test("a missing permission shows an alert and a message in the panel", async () => {
	const { fake, keys, errors } = setup();
	fake.trusted = false;
	const key = fakeKey<LayoutSettings>({ gap: 0 });
	await keys.press(key, key.settings);
	assert.equal(key.alerts, 1);
	assert.match(errors[0], /Accessibility/);
	const state = await keys.request(key, { event: "getState" });
	assert.equal(state?.trusted, false);
	assert.match(String(state?.message), /Accessibility/);
});
