// Points git at the hooks in .githooks. It runs from npm's prepare script, so
// it must do nothing, quietly, where there is no git checkout to point.
import { execFileSync } from "node:child_process";

try {
	execFileSync("git", ["config", "core.hooksPath", ".githooks"], {
		stdio: "ignore",
	});
} catch {
	// No git, or not a checkout: nothing to install.
}
