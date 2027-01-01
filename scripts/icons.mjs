// Draws the plugin's icons and default key images as SVG, then renders the PNG sizes Stream Deck needs.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..", "ai.berk.layout-manager.sdPlugin", "imgs");

const grid = (color, width) =>
	`<g fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16M12 12h9"/></g>`;
const undo = (color, width) =>
	`<path d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5v0a5.5 5.5 0 0 1-5.5 5.5H11" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const move = (color, width) =>
	`<g fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 12h8v8"/><path d="M14 8h4v4M18 8l-5 5" stroke-linecap="round"/></g>`;

const svg = (size, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24">${body}</svg>`;

function png(source, file, size) {
	mkdirSync(path.dirname(file), { recursive: true });
	writeFileSync(`${file}.svg`, source);
	execFileSync("rsvg-convert", ["-w", String(size), "-h", String(size), "-o", file, `${file}.svg`]);
	execFileSync("rm", [`${file}.svg`]);
}

// Action list icons are white line art.
writeFileSync(path.join(root, "actions/layout/icon.svg"), svg(20, grid("#FFFFFF", 2)).replace('width="20" height="20"', 'width="20" height="20"'));
writeFileSync(path.join(root, "actions/move-window/icon.svg"), svg(20, move("#FFFFFF", 2)));
writeFileSync(path.join(root, "actions/undo-layout/icon.svg"), svg(20, undo("#FFFFFF", 2)));
writeFileSync(path.join(root, "plugin/category-icon.svg"), svg(28, grid("#FFFFFF", 2)));

// Default key images, shown before the plugin draws its own.
const key = (body) =>
	`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3d4f6b"/><stop offset="1" stop-color="#1b2433"/></linearGradient></defs><rect width="144" height="144" fill="url(#g)"/><g transform="translate(42 42) scale(2.5)">${body}</g></svg>`;
writeFileSync(path.join(root, "actions/layout/key.svg"), key(grid("#d6e2f5", 1.8)));
writeFileSync(path.join(root, "actions/move-window/key.svg"), key(move("#d6e2f5", 1.8)));
writeFileSync(path.join(root, "actions/undo-layout/key.svg"), key(undo("#d6e2f5", 1.8)));

// Marketplace and category icons.
const mark = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4f7fd1"/><stop offset="1" stop-color="#1b2f55"/></linearGradient></defs><rect width="256" height="256" rx="56" fill="url(#g)"/><g transform="translate(48 48) scale(6.67)">${grid("#ffffff", 1.6)}</g></svg>`;
png(mark, path.join(root, "plugin/marketplace.png"), 256);
png(mark, path.join(root, "plugin/marketplace@2x.png"), 512);
png(svg(28, grid("#FFFFFF", 2)), path.join(root, "plugin/category-icon.png"), 28);
png(svg(28, grid("#FFFFFF", 2)), path.join(root, "plugin/category-icon@2x.png"), 56);
console.log("Icons written.");
