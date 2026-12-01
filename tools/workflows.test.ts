import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const directory = new URL("../.github/workflows/", import.meta.url);

/** Each `uses:` line of every workflow: the file, what it uses, and the rest of the line. */
function actionsUsed(): Array<{ file: string; action: string; rest: string }> {
	return readdirSync(directory)
		.filter((name) => name.endsWith(".yml"))
		.flatMap((file) => {
			const text = readFileSync(new URL(file, directory), "utf8");
			return [...text.matchAll(/^\s*(?:-\s+)?uses:\s*(\S+)(.*)$/gm)].map(
				(match) => ({ file, action: match[1] ?? "", rest: match[2] ?? "" }),
			);
		});
}

describe("the workflows", () => {
	it("pin every action to a commit and name the release it is", () => {
		const used = actionsUsed();
		expect(used.length).toBeGreaterThan(0);
		for (const { file, action, rest } of used) {
			// A tag can be moved to other code; a commit cannot.
			expect(action, `${file} uses ${action}`).toMatch(/@[0-9a-f]{40}$/);
			// Dependabot reads the comment to know which release to move to.
			expect(rest, `${file} uses ${action}`).toMatch(/#\s*v\d+(\.\d+)*\s*$/);
		}
	});
});
