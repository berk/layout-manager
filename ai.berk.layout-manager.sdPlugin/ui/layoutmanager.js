// The Layout key's settings panel.
(() => {
	const { streamDeckClient, useSettings } = SDPIComponents;
	const MAX_CELLS = 9;
	const $ = (id) => document.getElementById(id);

	let latest = {};
	let state;
	let editor; // { id, title, grid, path } while a custom layout is being edited

	streamDeckClient.didReceiveSettings.subscribe(({ payload }) => {
		if (!payload?.settings) return;
		latest = payload.settings;
		render();
	});
	const [read] = useSettings("__unused");

	/** Saves several settings in one update. */
	async function save(values) {
		await read();
		const entries = Object.entries(values);
		entries.forEach(([name, value], i) => {
			const [, set] = useSettings(name, null, 0, i === entries.length - 1);
			set(value);
		});
	}

	function request(payload) {
		return new Promise((resolve) => {
			const listener = ({ payload: response }) => {
				if (response?.event !== payload.event) return;
				streamDeckClient.sendToPropertyInspector.unsubscribe(listener);
				resolve(response);
			};
			streamDeckClient.sendToPropertyInspector.subscribe(listener);
			streamDeckClient.send("sendToPlugin", payload);
		});
	}

	function showMessage(text) {
		$("message-row").hidden = !text;
		$("message-row").querySelector(".message").textContent = text ?? "";
	}

	const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);

	// Grid helpers, mirroring the plugin's own layout code.

	function cellsOf(grid, area = { x: 0, y: 0, width: 1, height: 1 }) {
		if (grid.kind === "cell") return [area];
		const total = grid.children.reduce((sum, child) => sum + child.share, 0) || 1;
		const cells = [];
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

	const clone = (value) => JSON.parse(JSON.stringify(value));

	/** The grid node at a path of child indexes. */
	function nodeAt(grid, path) {
		return path.reduce((node, index) => node.children[index].grid, grid);
	}

	/** Replaces the node at a path, returning the new root. */
	function replaceAt(grid, path, replacement) {
		if (path.length === 0) return replacement;
		const copy = clone(grid);
		const parent = nodeAt(copy, path.slice(0, -1));
		parent.children[path.at(-1)].grid = replacement;
		return copy;
	}

	/** Removes the cell at a path. Its share goes to its siblings. */
	function removeAt(grid, path) {
		if (path.length === 0) return grid;
		const copy = clone(grid);
		const parent = nodeAt(copy, path.slice(0, -1));
		parent.children.splice(path.at(-1), 1);
		if (parent.children.length === 1) {
			// A split with one child is just that child.
			return replaceAt(copy, path.slice(0, -1), parent.children[0].grid);
		}
		return copy;
	}

	function currentLayout() {
		if (!state) return undefined;
		const id = latest.layoutId || state.defaultLayoutId;
		return state.layouts.find((layout) => layout.id === id) ?? state.layouts.find((layout) => layout.id === state.defaultLayoutId);
	}

	function savedApps() {
		try {
			const apps = JSON.parse(latest.apps || "[]");
			return Array.isArray(apps) ? apps : [];
		} catch {
			return [];
		}
	}

	// Rendering

	function render() {
		if (!state) return;
		const layout = currentLayout();

		$("access-row").hidden = state.trusted !== false;
		$("access-message").textContent = state.message ?? "";

		const select = $("layout");
		select.replaceChildren();
		const chosenId = latest.layoutId || state.defaultLayoutId;
		if (!state.layouts.some((item) => item.id === chosenId)) {
			select.append(el("option", { value: chosenId, textContent: "Deleted layout", disabled: true }));
		}
		const builtIn = el("optgroup", { label: "Built-in" });
		const custom = el("optgroup", { label: "Custom" });
		for (const item of state.layouts) {
			(item.builtIn ? builtIn : custom).append(el("option", { value: item.id, textContent: item.title }));
		}
		select.append(builtIn);
		if (custom.children.length > 0) select.append(custom);
		select.value = chosenId;

		const isCustom = layout && !layout.builtIn;
		$("edit-layout").hidden = !isCustom;
		$("delete-layout").hidden = !isCustom;

		renderPreview(layout);
		renderApps(layout);

		const displays = $("display");
		displays.replaceChildren(el("option", { value: "", textContent: "Display with the front window" }));
		for (const display of state.displays) displays.append(el("option", { value: display.id, textContent: display.name }));
		displays.value = latest.display ?? "";

		syncExtras();
		if (editor) renderEditor();
	}

	function place(node, cell) {
		const inset = 1.5;
		node.style.left = `calc(${cell.x * 100}% + ${inset}px)`;
		node.style.top = `calc(${cell.y * 100}% + ${inset}px)`;
		node.style.width = `calc(${cell.width * 100}% - ${inset * 2}px)`;
		node.style.height = `calc(${cell.height * 100}% - ${inset * 2}px)`;
	}

	function renderPreview(layout) {
		const preview = $("preview");
		preview.style.aspectRatio = String(state.aspect || 1.6);
		preview.replaceChildren();
		if (!layout) return;
		const apps = savedApps();
		cellsOf(layout.builtIn ? gridOf(layout.cells) : layout.grid).forEach((cell, index) => {
			const node = el("div", { className: "cell" });
			node.append(el("span", { className: "number", textContent: String(index + 1) }));
			const app = state.apps.find((item) => item.bundleId === apps[index]);
			if (apps[index]) node.append(el("span", { className: "app", textContent: app?.name ?? apps[index] }));
			place(node, cell);
			preview.append(node);
		});
	}

	/** Built-in layouts arrive as cells; the preview only needs their rectangles. */
	function gridOf(cells) {
		return { cells };
	}

	function renderApps(layout) {
		const container = $("apps");
		container.replaceChildren();
		if (!layout) return;
		const apps = savedApps();
		layout.cells.forEach((_, index) => {
			const row = el("div", { className: "app-row" });
			const select = el("select");
			select.setAttribute("aria-label", `App for cell ${index + 1}`);
			select.append(el("option", { value: "", textContent: "Any app" }));
			for (const app of state.apps) select.append(el("option", { value: app.bundleId, textContent: app.name }));
			if (apps[index] && !state.apps.some((app) => app.bundleId === apps[index])) {
				select.append(el("option", { value: apps[index], textContent: `${apps[index]} (not running)` }));
			}
			select.value = apps[index] ?? "";
			select.addEventListener("change", async () => {
				const next = layout.cells.map((_, i) => (i === index ? select.value : savedApps()[i] ?? ""));
				latest = { ...latest, apps: JSON.stringify(next) };
				renderPreview(layout);
				await save({ apps: JSON.stringify(next) });
			});
			row.append(el("span", { className: "cell-number", textContent: String(index + 1) }), select);
			container.append(row);
		});
	}

	// The custom layout editor

	function openEditor(layout) {
		editor = layout
			? { id: layout.id, title: layout.title, grid: clone(layout.grid), path: [0] }
			: { id: undefined, title: "", grid: { kind: "columns", children: [{ share: 1, grid: { kind: "cell" } }, { share: 1, grid: { kind: "cell" } }] }, path: [0] };
		$("layout-name").value = editor.title;
		$("editor").hidden = false;
		showMessage("");
		renderEditor();
	}

	function closeEditor() {
		editor = undefined;
		$("editor").hidden = true;
	}

	/** Paths of every cell in a grid, in reading order. */
	function cellPaths(grid, path = []) {
		if (grid.kind === "cell") return [path];
		return grid.children.flatMap((child, index) => cellPaths(child.grid, [...path, index]));
	}

	function renderEditor() {
		const container = $("grid-editor");
		container.replaceChildren();
		const paths = cellPaths(editor.grid);
		if (!paths.some((path) => path.join() === editor.path.join())) editor.path = paths[0];
		cellsOf(editor.grid).forEach((cell, index) => {
			const path = paths[index];
			const node = el("div", { className: "cell", textContent: String(index + 1) });
			if (path.join() === editor.path.join()) node.classList.add("selected");
			node.addEventListener("click", () => {
				editor.path = path;
				renderEditor();
			});
			place(node, cell);
			container.append(node);
		});

		const count = paths.length;
		$("split-columns").disabled = count >= MAX_CELLS;
		$("split-rows").disabled = count >= MAX_CELLS;
		$("remove-cell").disabled = count <= 1;

		const parentPath = editor.path.slice(0, -1);
		const shareRow = $("share-row");
		shareRow.hidden = editor.path.length === 0;
		if (!shareRow.hidden) {
			const parent = nodeAt(editor.grid, parentPath);
			const total = parent.children.reduce((sum, child) => sum + child.share, 0);
			const percent = Math.round((parent.children[editor.path.at(-1)].share / total) * 100);
			$("share").value = String(Math.min(90, Math.max(10, percent)));
			$("share-value").textContent = `${percent}%`;
		}
	}

	function splitSelected(kind) {
		const node = nodeAt(editor.grid, editor.path);
		if (node.kind !== "cell" || cellPaths(editor.grid).length >= MAX_CELLS) return;
		editor.grid = replaceAt(editor.grid, editor.path, {
			kind,
			children: [{ share: 1, grid: { kind: "cell" } }, { share: 1, grid: { kind: "cell" } }],
		});
		editor.path = [...editor.path, 0];
		renderEditor();
	}

	// Events

	$("layout").addEventListener("change", async () => {
		const id = $("layout").value;
		latest = { ...latest, layoutId: id, apps: "[]" };
		render();
		await save({ layoutId: id, apps: "[]" });
	});

	$("display").addEventListener("change", async () => {
		latest = { ...latest, display: $("display").value };
		await save({ display: $("display").value });
	});

	// Stream Deck doesn't echo the panel's own changes back, so react to the checkbox directly.
	const rotateBox = document.querySelector('sdpi-checkbox[setting="rotate"]');
	// Before the checkbox has loaded its setting, fall back to the saved value.
	const syncExtras = () => {
		const on = typeof rotateBox.value === "boolean" ? rotateBox.value : latest.rotate !== false;
		$("extras-row").hidden = !on;
	};
	rotateBox.addEventListener("change", syncExtras);
	rotateBox.addEventListener("click", () => setTimeout(syncExtras));
	customElements.whenDefined("sdpi-checkbox").then(() => setTimeout(syncExtras, 300));

	$("refresh").addEventListener("click", load);
	$("new-layout").addEventListener("click", () => openEditor());
	$("edit-layout").addEventListener("click", () => openEditor(currentLayout()));
	$("cancel-layout").addEventListener("click", closeEditor);
	$("split-columns").addEventListener("click", () => splitSelected("columns"));
	$("split-rows").addEventListener("click", () => splitSelected("rows"));
	$("remove-cell").addEventListener("click", () => {
		editor.grid = removeAt(editor.grid, editor.path);
		editor.path = [];
		renderEditor();
	});
	$("share").addEventListener("input", () => {
		const parent = nodeAt(editor.grid, editor.path.slice(0, -1));
		const index = editor.path.at(-1);
		const others = parent.children.reduce((sum, child, i) => (i === index ? sum : sum + child.share), 0);
		const percent = Number($("share").value) / 100;
		// Solve share / (share + others) = percent.
		parent.children[index].share = (percent / (1 - percent)) * others;
		renderEditor();
	});

	$("save-layout").addEventListener("click", async () => {
		const response = await request({ event: "saveLayout", id: editor.id, title: $("layout-name").value, grid: editor.grid });
		if (response.error) return showMessage(response.error);
		closeEditor();
		await load();
		latest = { ...latest, layoutId: response.id, apps: "[]" };
		render();
		await save({ layoutId: response.id, apps: "[]" });
	});

	$("delete-layout").addEventListener("click", async () => {
		const layout = currentLayout();
		if (!layout || layout.builtIn) return;
		const response = await request({ event: "deleteLayout", id: layout.id });
		if (response.error) return showMessage(response.error);
		await load();
		if (latest.layoutId === layout.id) {
			latest = { ...latest, layoutId: state.defaultLayoutId, apps: "[]" };
			await save({ layoutId: state.defaultLayoutId, apps: "[]" });
		}
		render();
	});

	$("access-button").addEventListener("click", async () => {
		await request({ event: "requestAccess" });
		setTimeout(load, 1500);
	});

	async function load() {
		$("refresh").disabled = true;
		const response = await request({ event: "getState" });
		$("refresh").disabled = false;
		if (response.error) showMessage(response.error);
		else showMessage("");
		state = response;
		await read();
		render();
	}

	// Built-in layouts are drawn from their cells, so give them a grid-like shape for the preview.
	const originalCellsOf = cellsOf;
	cellsOf = (grid, area) => (grid.cells ? grid.cells : originalCellsOf(grid, area));

	streamDeckClient.didReceiveSettings.subscribe(() => {});
	load();
	// Pick up apps that start or quit while the panel is open.
	setInterval(() => !editor && load(), 5000);
})();
