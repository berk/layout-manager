# Layout Manager

Layout Manager is an [Elgato Stream Deck](https://www.elgato.com/stream-deck) plugin for arranging the windows on your Mac. Give a key a layout, press it, and the windows on the current desktop snap into place. It works on its own, with no other window manager required.

- **Arrange with one press.** Pick from 12 built-in layouts, or build your own.
- **Rotate with more presses.** Each press moves every window up a cell and brings in the next window, so every window gets a turn.
- **Move one window, or several.** A **Move Window** key uses the same placements as macOS: halves, quarters, Fill, Center, Arrange, and Previous Size.
- **Go back.** After the last rotation, the next press puts every window back where it was. An **Undo Layout** key does the same at any time.
- **Pin apps to cells.** Choose which app starts in each cell.

## Contents

- [Requirements](#requirements)
- [Installation](#installation)
- [Getting started](#getting-started)
- [Actions](#actions)
- [Layout settings](#layout-settings)
- [Move Window settings](#move-window-settings)
- [Custom layouts](#custom-layouts)
- [Troubleshooting](#troubleshooting)
- [Development](#development)
- [Architecture](#architecture)

## Requirements

- macOS 15 or later
- [Stream Deck](https://www.elgato.com/downloads) 7.1 or later
- [Node.js](https://nodejs.org/) 24 or later, [pnpm](https://pnpm.io/installation), and Apple's Swift compiler (from [Xcode](https://developer.apple.com/xcode/) or `xcode-select --install`), only to build the plugin from source

## Installation

### Build and link from source

```sh
cd layout-manager

pnpm install
pnpm build
pnpm exec streamdeck dev
pnpm exec streamdeck link ai.berk.layout-manager.sdPlugin
pnpm exec streamdeck restart ai.berk.layout-manager
```

A linked install depends on the checkout staying where it is. If you move the folder, link it again.

### Create an installer

```sh
pnpm build
pnpm exec streamdeck pack ai.berk.layout-manager.sdPlugin --output dist
```

Copy the `.streamDeckPlugin` file from `dist` to another Mac and double-click it.

### Uninstall

```sh
pnpm exec streamdeck unlink ai.berk.layout-manager
```

## Getting started

1. Open the Stream Deck app and find the **Layout Manager** category in the actions list.
2. Drag **Layout** onto an empty key. It starts with the **Two columns** layout. Drag **Move Window** onto another key to tile the front window; it starts with **Left**.
3. Press the key. The first time, Layout Manager asks for Accessibility access. Click **Open System Settings**, turn on **Stream Deck** under **Privacy & Security › Accessibility**, and press the key again.

macOS requires Accessibility access for any app that moves other apps' windows. Layout Manager uses it only to read and change window positions.

## Actions

### Layout

Arranges the windows on the current desktop of one display.

1. **First press:** Layout Manager remembers where every window is. The windows line up from front to back: the frontmost window goes in cell 1, the next in cell 2, and so on.
2. **Next presses:** Each window moves up one cell, and the next window waiting behind them enters the last cell. With two windows in two columns, the second press swaps them.
3. **Last press:** Once every window has had a turn in cell 1, the next press puts every window back where it started. The press after that starts over.

For example, with four windows and two columns:

| Press | Left | Right |
| --- | --- | --- |
| 1 | Window 1 | Window 2 |
| 2 | Window 2 | Window 3 |
| 3 | Window 3 | Window 4 |
| 4 | Window 4 | Window 1 |
| 5 | Back to the original positions | |

More details:

- With fewer windows than cells, the empty cells rotate too, so each window visits every cell.
- Extra windows stay behind the layout until their turn comes.
- Clicking between windows doesn't interrupt the rotation. Moving, resizing, or closing one of the windows yourself starts a fresh cycle on the next press.
- Switching to a different Layout key keeps the positions from before the first arrangement, so going back still returns to where you began.
- Minimized windows, full-screen windows, dialogs, and windows that can't be resized are left alone.

The key shows a miniature of its layout and the layout's name. While its layout is showing, the key is highlighted, and during a rotation it shows the step, such as **2/4**.

### Move Window

Moves the front window, or arranges several windows, using the same placements as macOS **Window › Move & Resize**.

| Group | Placements | What it does |
| --- | --- | --- |
| **Size** | Fill, Center | Fill expands the front window to the display. Center keeps its size and centers it. |
| **Halves** | Left, Right, Top, Bottom | Moves the front window to that half of the display. |
| **Quarters** | Top Left, Top Right, Bottom Left, Bottom Right | Moves the front window to that corner. |
| **Arrange** | Left & Right, Right & Left, Top & Bottom, Bottom & Top, Quarters, Left & Quarters, Right & Quarters, Top & Quarters, Bottom & Quarters | Puts the front window in the first cell, then fills the other cells with the next windows on the display. |
| **Restore** | Previous Size | Puts the front window back where it was before a Move Window key moved it. |

The key shows a miniature of the placement. While the front window is already in that placement, the key is highlighted. **Previous Size** is gray when there is nothing to restore.

Halves, quarters, Fill, and Center move only the front window. Arrange needs the windows that belong in the other cells; if fewer windows are open, the available windows still take the first cells.

### Undo Layout

Puts every window on the display back where it was before a Layout key moved it. The key is gray when there is nothing to undo. There is nothing to configure.

## Layout settings

| Setting | What it does |
| --- | --- |
| **Layout** | The layout to apply. **Two columns** by default. |
| **Apps** | Optionally choose the app whose window starts in each cell. Cells left on **Any app** take the next window. |
| **Rotate windows on each press** | On by default. When off, the key switches between the layout and the original positions. |
| **Include extra windows in the rotation** | On by default, and shown while rotation is on. When off, only the windows that fit in the layout rotate, and the rest stay where they are. |
| **Display** | The display to arrange. By default, the display holding the front window. |
| **Gap** | The space between windows and around the edges of the screen, from 0 to 40 points. 8 by default. |

Apps assigned to cells set the starting order and then rotate with the other windows. To always put the same apps in the same cells, turn rotation off.

The preview shows the layout's cells and the apps assigned to them. The refresh button picks up apps you opened or quit.

## Move Window settings

| Setting | What it does |
| --- | --- |
| **Placement** | The macOS placement to apply. **Left** by default. |
| **Display** | The display to move windows onto. By default, the display holding the front window. |
| **Gap** | The space between windows and around the edges of the screen, from 0 to 40 points. 0 by default, matching macOS tiling. |

The preview shows the cells the placement uses. For Arrange, cell 1 is the front window.

## Custom layouts

1. Click **New layout**.
2. Click a cell to select it, then **Split ↔** to divide it into columns or **Split ↕** to divide it into rows.
3. Use **Share** to change how much of the split the selected cell takes, and **Remove** to delete it.
4. Give the layout a name and click **Save layout**.

A layout can have up to 9 cells. Custom layouts are shared by every Layout key. **Edit** changes a layout for all keys that use it, and **Delete** removes it. Keys that used a deleted layout fall back to **Two columns**.

## Troubleshooting

When an action fails, the key flashes a warning triangle and Layout Manager writes the reason to its log. Look in the plugin's `logs` folder:

```sh
# Linked install, from the project folder
cat ai.berk.layout-manager.sdPlugin/logs/ai.berk.layout-manager.0.log

# Packaged install
cat ~/Library/Application\ Support/com.elgato.StreamDeck/Plugins/ai.berk.layout-manager.sdPlugin/logs/ai.berk.layout-manager.0.log
```

| Problem | What to do |
| --- | --- |
| The key warns and the log mentions Accessibility. | Turn on **Stream Deck** in **System Settings › Privacy & Security › Accessibility**. If it's already on, turn it off and on again. |
| A window doesn't shrink to fit its cell. | Some apps have a minimum window size. The window keeps its minimum size and may overlap the next cell. |
| A window on another display doesn't move. | Keys arrange one display. Choose the display in the key's settings. |
| Pressing the key doesn't go back as expected. | A window was moved or closed, so Layout Manager started a new cycle from the current positions. |

## Development

| Command | Description |
| --- | --- |
| `pnpm build` | Compiles the Swift helper and builds the plugin at `ai.berk.layout-manager.sdPlugin/bin/plugin.js`. |
| `pnpm watch` | Rebuilds on save and restarts the plugin in Stream Deck. |
| `pnpm test` | Type-checks the source and runs the unit tests. |
| `pnpm validate` | Validates the plugin with the Stream Deck CLI. |
| `node scripts/icons.mjs` | Redraws the plugin icons. Needs `rsvg-convert`. |

### Testing

Tests live in `test/` and use Node's built-in test runner. They run the real arrangement code against windows kept in memory, so they never move your own windows.

### Trying the helper

The helper prints JSON, so you can try it from a terminal. macOS checks Accessibility access for the app running the terminal, so grant access to that app first.

```sh
ai.berk.layout-manager.sdPlugin/bin/window-helper list
```

## Architecture

```text
Stream Deck key / settings panel
        │
        ▼
src/keys/            Decides what each key shows and does
        │
        ▼
src/layout/          Layouts, geometry, and the rotate-and-restore cycle
        │
        ▼
src/windows/         Runs the helper and maps errors
        │
        ▼
native/main.swift    Lists and moves windows through the Accessibility API
```

```text
layout-manager/
├── ai.berk.layout-manager.sdPlugin/   The plugin Stream Deck loads
│   ├── manifest.json
│   ├── bin/                        Build output, including the helper (generated)
│   ├── imgs/                       Plugin, action, and default key images
│   └── ui/                         The Layout and Move Window settings panels
├── native/main.swift               The window helper
├── scripts/                        Helper build and icon scripts
├── src/
│   ├── plugin.ts                   Entry point
│   ├── key.ts                      KeyAction base class and error handling
│   ├── icons.ts                    Key images drawn from layouts and placements
│   ├── actions/key-action.ts       Stream Deck SDK adapter
│   ├── keys/layout.ts              Layout and Undo Layout keys
│   ├── keys/move.ts                Move Window keys
│   ├── layout/                     Layouts, placements, the cycle, and custom layout storage
│   └── windows/                    Helper client
└── test/                           Unit tests
```

The helper is a short-lived command-line tool built for Apple Silicon and Intel. It lists the standard windows on the current desktop from front to back, and moves them with the Accessibility API. macOS checks Accessibility access for Stream Deck, because Stream Deck starts the plugin.

Custom layouts are stored in the plugin's global settings. The rotation state is kept in memory and resets when the plugin restarts.
