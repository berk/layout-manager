import streamDeck from "@elgato/streamdeck";
import { StreamDeckKeyAction } from "./actions/key-action";
import { Arranger } from "./layout/cycle";
import { Mover } from "./layout/mover";
import { LayoutStore } from "./layout/store";
import { KeyRefresh, LayoutKeys, UndoLayoutKeys } from "./keys/layout";
import { MoveWindowKeys } from "./keys/move";
import { WindowClient } from "./windows/client";

streamDeck.logger.setLevel("info");

const logError = (message: string) => streamDeck.logger.error(message);
const windows = new WindowClient();
const arranger = new Arranger(windows);
const mover = new Mover(windows, arranger);
const store = new LayoutStore({
	read: () => streamDeck.settings.getGlobalSettings(),
	write: (settings) => streamDeck.settings.setGlobalSettings(settings as Record<string, never>),
});
const refresh = new KeyRefresh();

// Editing or deleting a custom layout changes the keys that use it.
store.onChange(() => void refresh.all());

streamDeck.actions.registerAction(new StreamDeckKeyAction("layout", new LayoutKeys(windows, arranger, store, refresh, logError)));
streamDeck.actions.registerAction(new StreamDeckKeyAction("move-window", new MoveWindowKeys(windows, mover, refresh, logError)));
streamDeck.actions.registerAction(new StreamDeckKeyAction("undo-layout", new UndoLayoutKeys(arranger, refresh, logError)));

streamDeck.connect();
