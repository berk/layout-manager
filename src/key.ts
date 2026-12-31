/** The parts of a Stream Deck key that actions use. */
export interface Key<S> {
	readonly id: string;
	getSettings(): Promise<S>;
	setSettings(settings: S): Promise<void>;
	setTitle(title?: string): Promise<void>;
	setImage(image?: string): Promise<void>;
	showAlert(): Promise<void>;
	showOk(): Promise<void>;
}

export type PickerItem = { value: string; label: string; detail?: string; data?: Record<string, string> };
export type PickerGroup = { label: string; children: PickerItem[] };

/** A request from an action's settings panel, with optional data. */
export type PanelRequest = { event: string; [key: string]: unknown };

/** Answer to a request from an action's settings panel. */
export type PanelResponse = { event: string; error?: string; [key: string]: unknown };

/** Thrown when a key is pressed before it has been set up, or can't run right now. */
export class SetupError extends Error {}

/** Behavior of an action, independent of the Stream Deck SDK. */
export abstract class KeyAction<S extends object> {
	constructor(protected readonly logError: (message: string) => void) {}

	async appear(key: Key<S>, settings: S): Promise<void> {
		await this.draw(key, settings);
	}

	disappear(_id: string): void {}

	async settingsChanged(key: Key<S>, settings: S): Promise<void> {
		await this.draw(key, settings);
	}

	async press(key: Key<S>, settings: S): Promise<void> {
		try {
			await this.run(key, settings);
		} catch (error) {
			this.logError(messageOf(error));
			await key.showAlert();
		}
	}

	async request(key: Key<S>, request: PanelRequest): Promise<PanelResponse | undefined> {
		const handle = this.handlers[request.event];
		if (!handle) return undefined;
		try {
			return { event: request.event, ...(await handle(key, request)) };
		} catch (error) {
			this.logError(`${request.event} failed: ${messageOf(error)}`);
			return { event: request.event, items: [], error: messageOf(error) };
		}
	}

	protected handlers: Record<string, (key: Key<S>, request: PanelRequest) => Promise<Record<string, unknown>>> = {};

	protected abstract draw(key: Key<S>, settings: S): Promise<void>;
	protected abstract run(key: Key<S>, settings: S): Promise<void>;
}

export function messageOf(error: unknown): string {
	if (error instanceof SetupError || (error instanceof Error && error.name === "WindowError")) return error.message;
	return `Something went wrong: ${error instanceof Error ? error.message : String(error)}`;
}

const MAX_LINE = 11;

/** Fits a name onto at most two lines of a key. */
export function wrapTitle(title: string): string[] {
	const chars = (text: string) => Array.from(text);
	const clip = (text: string) => {
		const all = chars(text);
		return all.length > MAX_LINE ? `${all.slice(0, MAX_LINE - 1).join("").trimEnd()}…` : text;
	};

	const words = title.trim().split(/\s+/).filter(Boolean);
	const whole = words.join(" ");
	if (chars(whole).length <= MAX_LINE || words.length === 1) return [clip(whole)];

	let first = words.shift()!;
	while (words.length > 0 && chars(`${first} ${words[0]}`).length <= MAX_LINE) first += ` ${words.shift()}`;
	return [clip(first), clip(words.join(" "))];
}
