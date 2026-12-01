import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const script = fileURLToPath(new URL("./install-hooks.mjs", import.meta.url));

async function inNewDirectory(use: (directory: string) => void): Promise<void> {
	const directory = await mkdtemp(join(tmpdir(), "easy-grader-hooks-"));
	try {
		use(directory);
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
}

describe("install-hooks", () => {
	it("points a checkout at .githooks", async () => {
		await inNewDirectory((directory) => {
			execFileSync("git", ["init", "-q"], { cwd: directory });
			execFileSync(process.execPath, [script], { cwd: directory });
			const path = execFileSync("git", ["config", "core.hooksPath"], {
				cwd: directory,
				encoding: "utf8",
			});
			expect(path.trim()).toBe(".githooks");
		});
	});

	it("does nothing, and does not fail, outside a checkout", async () => {
		await inNewDirectory((directory) => {
			expect(() =>
				execFileSync(process.execPath, [script], {
					cwd: directory,
					// Keep git from finding a repository above the temporary directory.
					env: { ...process.env, GIT_CEILING_DIRECTORIES: directory },
				}),
			).not.toThrow();
		});
	});
});
