import { test as base, expect, type Page } from "@playwright/test";
import { Backend } from "./backend";

/** A page under test plus everything it printed, alerted or asked for. */
export class App {
	readonly consoleErrors: string[] = [];
	readonly consoleLogs: string[] = [];
	readonly pageErrors: string[] = [];
	/** Violations of the page's own policy, as the browser reported them. */
	readonly cspViolations: string[] = [];
	readonly dialogs: string[] = [];

	constructor(
		readonly page: Page,
		readonly backend: Backend,
	) {
		page.on("console", (message) => {
			if (message.type() === "error") this.consoleErrors.push(message.text());
			if (message.type() === "log") this.consoleLogs.push(message.text());
		});
		page.on("pageerror", (error) => this.pageErrors.push(error.message));
		page.on("dialog", async (dialog) => {
			this.dialogs.push(dialog.message());
			await dialog.dismiss();
		});
	}

	/**
	 * Listens for policy violations from the page's own event, not from the
	 * console, whose wording differs between browsers. Call before opening a page.
	 */
	async watchPolicy(): Promise<void> {
		await this.page.exposeFunction(
			"reportPolicyViolation",
			(report: string) => {
				this.cspViolations.push(report);
			},
		);
		await this.page.addInitScript(() => {
			document.addEventListener("securitypolicyviolation", (event) => {
				const report = `${event.effectiveDirective} blocked ${event.blockedURI}: ${event.originalPolicy}`;
				(
					window as unknown as { reportPolicyViolation(text: string): void }
				).reportPolicyViolation(report);
			});
		});
	}

	/** Returns the policy violations so far and forgets them. */
	takeCspViolations(): string[] {
		return this.cspViolations.splice(0);
	}

	async open(path: string): Promise<void> {
		await this.page.goto(`/${path}`);
		// A page says it is ready once it has drawn itself and loaded its data.
		await this.page.locator("html[data-ready]").waitFor({ state: "attached" });
	}

	/** Waits until nothing on the page is marked aria-busy. */
	async idle(): Promise<void> {
		await this.page.waitForFunction(
			() => !document.querySelector('[aria-busy="true"]'),
		);
	}
}

export const test = base.extend<{ app: App }>({
	app: async ({ page, context }, use) => {
		const app = new App(page, await Backend.attach(context));
		await app.watchPolicy();
		await use(app);
		// Leftover debug output would show up here in every spec.
		expect(app.consoleLogs, "the page wrote to the console").toEqual([]);
		expect(
			app.cspViolations,
			"the page broke its own content security policy",
		).toEqual([]);
		expect(
			app.backend.insecure,
			"the page made a request without HTTPS",
		).toEqual([]);
	},
});

export { expect };
