import { type CustomLayout, isGrid } from "./layouts";

/** Reads and writes the plugin's global settings, where custom layouts are kept. */
export interface SettingsStore {
	read(): Promise<Record<string, unknown>>;
	write(settings: Record<string, unknown>): Promise<void>;
}

/** Custom layouts, shared by every key. */
export class LayoutStore {
	private readonly listeners = new Set<() => void>();

	constructor(private readonly settings: SettingsStore) {}

	onChange(listener: () => void): void {
		this.listeners.add(listener);
	}

	async list(): Promise<CustomLayout[]> {
		const { layouts } = await this.settings.read();
		if (!Array.isArray(layouts)) return [];
		return layouts.filter(
			(layout): layout is CustomLayout =>
				layout && typeof layout.id === "string" && typeof layout.title === "string" && isGrid(layout.grid),
		);
	}

	/** Adds a layout, or replaces the one with the same id. */
	async save(layout: CustomLayout): Promise<void> {
		const layouts = (await this.list()).filter((other) => other.id !== layout.id);
		await this.settings.write({ layouts: [...layouts, layout] });
		this.changed();
	}

	async remove(id: string): Promise<void> {
		await this.settings.write({ layouts: (await this.list()).filter((layout) => layout.id !== id) });
		this.changed();
	}

	private changed(): void {
		for (const listener of this.listeners) listener();
	}
}
