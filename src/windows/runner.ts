import { execFile } from "node:child_process";
import path from "node:path";

/** Long enough for the user to answer a permission prompt. */
const HELPER_TIMEOUT_MS = 30_000;

/** Runs the native helper. Replaced by a stub in tests. */
export interface WindowRunner {
	run(command: string, args?: string[]): Promise<string>;
}

export class CommandError extends Error {
	constructor(
		message: string,
		readonly timedOut = false,
	) {
		super(message);
	}
}

/** The helper sits next to the bundled plugin script. */
export const HELPER_PATH = path.join(path.dirname(path.resolve(process.argv[1] ?? ".")), "window-helper");

export const helperRunner: WindowRunner = {
	run: (command, args = []) =>
		new Promise((resolve, reject) => {
			execFile(HELPER_PATH, [command, ...args], { timeout: HELPER_TIMEOUT_MS, encoding: "utf8" }, (error, stdout, stderr) => {
				if (error && !stdout.trim()) {
					reject(new CommandError(stderr.trim() || error.message, Boolean(error.killed)));
				} else {
					resolve(stdout.trim());
				}
			});
		}),
};
