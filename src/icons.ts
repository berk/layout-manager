import type { Cell } from "./layout/layouts";
import type { PlacementOption } from "./layout/placements";

export type Tone = "default" | "active" | "idle";

const TONES: Record<Tone, [string, string, string]> = {
	default: ["#3d4f6b", "#1b2433", "#d6e2f5"],
	active: ["#4f7fd1", "#23427a", "#ffffff"],
	idle: ["#3a4650", "#1c2228", "#8d9aa5"],
};

export function svgUrl(svg: string): string {
	return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function background([top, bottom]: [string, string, string]): string {
	return (
		`<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient></defs>` +
		`<rect width="144" height="144" fill="url(#g)"/>`
	);
}

/** A key showing a miniature of the layout, with numbered cells. */
export function layoutKeySvg(cells: Cell[], { tone = "default", lines = 1 }: { tone?: Tone; lines?: number } = {}): string {
	const colors = TONES[tone];
	const size = lines > 1 ? 58 : 66;
	const left = (144 - size) / 2;
	const top = lines > 1 ? 14 : 18;
	const gap = 3;
	const shapes = cells
		.map((cell, index) => {
			const x = left + cell.x * size + gap / 2;
			const y = top + cell.y * size + gap / 2;
			const width = Math.max(2, cell.width * size - gap);
			const height = Math.max(2, cell.height * size - gap);
			const label =
				width >= 14 && height >= 14
					? `<text x="${x + width / 2}" y="${y + height / 2}" fill="${colors[2]}" font-family="-apple-system, Helvetica, Arial, sans-serif" font-size="11" font-weight="600" text-anchor="middle" dominant-baseline="central">${index + 1}</text>`
					: "";
			return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="3" fill="${colors[2]}" fill-opacity="0.18" stroke="${colors[2]}" stroke-width="2"/>${label}`;
		})
		.join("");
	return `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">${background(colors)}${shapes}</svg>`;
}

/** A key showing where a Move Window placement puts windows. */
export function moveKeySvg(placement: PlacementOption, { tone = "default", lines = 1 }: { tone?: Tone; lines?: number } = {}): string {
	if (placement.kind === "previous") return undoKeySvg({ tone, lines });
	const colors = TONES[tone];
	const size = lines > 1 ? 58 : 66;
	const left = (144 - size) / 2;
	const top = lines > 1 ? 14 : 18;
	const gap = 3;
	const outline = `<rect x="${left}" y="${top}" width="${size}" height="${size}" rx="4" fill="none" stroke="${colors[2]}" stroke-width="2"/>`;

	if (placement.kind === "center") {
		const width = size * 0.46;
		const height = size * 0.4;
		const x = left + (size - width) / 2;
		const y = top + (size - height) / 2;
		return (
			`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">${background(colors)}` +
			`${outline}<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="3" fill="${colors[2]}" fill-opacity="0.85"/></svg>`
		);
	}

	const cells = placement.cells.length > 0 ? placement.cells : [{ x: 0, y: 0, width: 1, height: 1 }];
	const shapes = cells
		.map((cell, index) => {
			const x = left + cell.x * size + gap / 2;
			const y = top + cell.y * size + gap / 2;
			const width = Math.max(2, cell.width * size - gap);
			const height = Math.max(2, cell.height * size - gap);
			const filled = placement.kind !== "arrange" || index === 0;
			const label =
				placement.kind === "arrange" && width >= 14 && height >= 14
					? `<text x="${x + width / 2}" y="${y + height / 2}" fill="${colors[2]}" font-family="-apple-system, Helvetica, Arial, sans-serif" font-size="11" font-weight="600" text-anchor="middle" dominant-baseline="central">${index + 1}</text>`
					: "";
			return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="3" fill="${colors[2]}" fill-opacity="${filled ? 0.85 : 0.18}" stroke="${colors[2]}" stroke-width="2"/>${label}`;
		})
		.join("");
	return `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">${background(colors)}${outline}${shapes}</svg>`;
}

/** A key with a curved undo arrow above the title. */
export function undoKeySvg({ tone = "default", lines = 1 }: { tone?: Tone; lines?: number } = {}): string {
	const colors = TONES[tone];
	const centerY = lines > 1 ? 48 : 56;
	const arrow = "M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5v0a5.5 5.5 0 0 1-5.5 5.5H11";
	return (
		`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">${background(colors)}` +
		`<g transform="translate(42 ${centerY - 30}) scale(2.5)" fill="none" stroke="${colors[2]}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${arrow}"/></g></svg>`
	);
}
