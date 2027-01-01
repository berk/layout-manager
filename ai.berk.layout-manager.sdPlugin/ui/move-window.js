// The Move Window key's settings panel.
(() => {
	const { streamDeckClient, useSettings } = SDPIComponents;
	const $ = (id) => document.getElementById(id);

	let latest = {};
	let state;

	streamDeckClient.didReceiveSettings.subscribe(({ payload }) => {
		if (!payload?.settings) return;
		latest = payload.settings;
		render();
	});
	const [read] = useSettings("__unused");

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

	function currentPlacement() {
		if (!state) return undefined;
		const id = latest.placementId || state.defaultPlacementId;
		return state.placements.find((placement) => placement.id === id) ?? state.placements.find((placement) => placement.id === state.defaultPlacementId);
	}

	function hintFor(placement) {
		if (!placement) return "";
		if (placement.kind === "arrange") return "The front window goes in cell 1. The next windows on the display fill the other cells.";
		if (placement.kind === "center") return "Centers the front window on the display without changing its size.";
		if (placement.kind === "previous") return "Puts the front window back where it was before a Move Window key moved it.";
		if (placement.kind === "fill") return "Expands the front window to fill the display.";
		return "Moves the front window to this part of the display.";
	}

	function render() {
		if (!state) return;
		const placement = currentPlacement();

		$("access-row").hidden = state.trusted !== false;
		$("access-message").textContent = state.message ?? "";

		const select = $("placement");
		select.replaceChildren();
		const groups = new Map();
		for (const item of state.placements) {
			if (!groups.has(item.group)) groups.set(item.group, el("optgroup", { label: item.group }));
			groups.get(item.group).append(el("option", { value: item.id, textContent: item.title }));
		}
		select.append(...groups.values());
		select.value = placement?.id ?? state.defaultPlacementId;

		renderPreview(placement);
		$("placement-hint").textContent = hintFor(placement);

		const displays = $("display");
		displays.replaceChildren(el("option", { value: "", textContent: "Display with the front window" }));
		for (const display of state.displays) displays.append(el("option", { value: display.id, textContent: display.name }));
		displays.value = latest.display ?? "";
	}

	function place(node, cell) {
		const inset = 1.5;
		node.style.left = `calc(${cell.x * 100}% + ${inset}px)`;
		node.style.top = `calc(${cell.y * 100}% + ${inset}px)`;
		node.style.width = `calc(${cell.width * 100}% - ${inset * 2}px)`;
		node.style.height = `calc(${cell.height * 100}% - ${inset * 2}px)`;
	}

	function renderPreview(placement) {
		const preview = $("preview");
		preview.style.aspectRatio = String(state.aspect || 1.6);
		preview.replaceChildren();
		if (!placement) return;

		if (placement.kind === "previous") {
			const node = el("div", { className: "cell", textContent: "Previous size" });
			place(node, { x: 0.18, y: 0.22, width: 0.64, height: 0.56 });
			preview.append(node);
			return;
		}

		if (placement.kind === "center") {
			const node = el("div", { className: "cell filled", textContent: "1" });
			place(node, { x: 0.27, y: 0.3, width: 0.46, height: 0.4 });
			preview.append(node);
			return;
		}

		placement.cells.forEach((cell, index) => {
			const node = el("div", { className: index === 0 || placement.kind === "arrange" ? "cell filled" : "cell" });
			if (placement.kind === "arrange") node.append(el("span", { className: "number", textContent: String(index + 1) }));
			place(node, cell);
			preview.append(node);
		});
	}

	$("placement").addEventListener("change", async () => {
		latest = { ...latest, placementId: $("placement").value };
		render();
		await save({ placementId: $("placement").value });
	});

	$("display").addEventListener("change", async () => {
		latest = { ...latest, display: $("display").value };
		await save({ display: $("display").value });
	});

	$("refresh").addEventListener("click", load);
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

	load();
	setInterval(load, 5000);
})();
