import type { Page } from "@playwright/test";
import { expect, test } from "../support/app";
import { pages } from "../support/pages";

// A page has to fit its window however the window or the text is sized: no
// sideways scrolling, and nothing cut off (WCAG 1.4.4, 1.4.10 and 1.4.12).
// Axe checks none of this.

/** What sticks out of the window or is clipped by its container, by name. */
async function misfits(page: Page): Promise<string[]> {
	return page.evaluate(() => {
		const width = document.documentElement.clientWidth;
		const found: string[] = [];
		const name = (element: Element) =>
			`${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ""}`;
		const scrolls = (value: string) => value === "auto" || value === "scroll";
		for (const element of document.body.querySelectorAll("*")) {
			const style = getComputedStyle(element);
			// What is inside something that scrolls on its own can be reached.
			let reachable = false;
			for (
				let up = element.parentElement;
				up && up !== document.body;
				up = up.parentElement
			) {
				reachable ||= scrolls(getComputedStyle(up).overflowX);
			}
			const box = element.getBoundingClientRect();
			// Text kept out of sight for a screen reader is clipped on purpose.
			if (box.width <= 1 && box.height <= 1) continue;
			if (
				!reachable &&
				box.width > 0 &&
				(box.right > width + 0.5 || box.left < -0.5)
			) {
				found.push(`${name(element)} sticks out of the window`);
			}
			const cuts = (value: string) => value === "hidden" || value === "clip";
			if (
				(cuts(style.overflowX) || cuts(style.overflowY)) &&
				(element.scrollWidth > element.clientWidth + 1 ||
					element.scrollHeight > element.clientHeight + 1)
			) {
				found.push(`${name(element)} cuts off its content`);
			}
		}
		if (document.documentElement.scrollWidth > width) {
			found.push("the page scrolls sideways");
		}
		return found;
	});
}

const windows = [
	{ name: "a 320px window, as at 400% zoom", width: 320, height: 568 },
	{ name: "a phone on its side", width: 844, height: 390 },
	{ name: "a small phone on its side", width: 568, height: 320 },
];

for (const { name, width, height } of windows) {
	test.describe(name, () => {
		test.use({ viewport: { width, height } });

		for (const path of pages) {
			test(`${path} fits`, async ({ app }) => {
				await app.open(path);
				await app.idle();
				expect(await misfits(app.page)).toEqual([]);
			});
		}
	});
}

test.describe("with larger text", () => {
	for (const path of pages) {
		test(`${path} fits with the text at 200%`, async ({ app }) => {
			await app.open(path);
			await app.idle();
			await app.page.evaluate(() => {
				document.documentElement.style.fontSize = "200%";
			});
			expect(await misfits(app.page)).toEqual([]);
		});

		// Widths depend on the machine's fonts, and CI's system-ui is DejaVu Sans,
		// one of the widest, so try that here whatever the machine has.
		test(`${path} fits with the text at 200% in a wide font`, async ({
			app,
		}) => {
			await app.open(path);
			await app.idle();
			await app.page.evaluate(() => {
				document.documentElement.style.fontSize = "200%";
				const sheet = new CSSStyleSheet();
				sheet.replaceSync(
					"* { font-family: 'DejaVu Sans', Verdana, sans-serif !important; }",
				);
				document.adoptedStyleSheets = [sheet];
			});
			expect(await misfits(app.page)).toEqual([]);
		});

		test(`${path} sets its controls in the size of the text around them`, async ({
			app,
		}) => {
			await app.open(path);
			await app.idle();
			await app.page.evaluate(() => {
				document.documentElement.style.fontSize = "200%";
			});
			const sizes = await app.page.evaluate(() => {
				const size = (element: Element) => getComputedStyle(element).fontSize;
				const text = size(document.body);
				return [...document.querySelectorAll("button, input, select, textarea")]
					.filter((control) => size(control) !== text)
					.map(
						(control) =>
							`${control.tagName.toLowerCase()}#${control.id} is ${size(control)}, not ${text}`,
					);
			});
			expect(sizes).toEqual([]);
		});

		test(`${path} fits with the text spacing of WCAG 1.4.12`, async ({
			app,
		}) => {
			await app.open(path);
			await app.idle();
			// The spacing the criterion names, as a stylesheet no policy can refuse.
			await app.page.evaluate(() => {
				const sheet = new CSSStyleSheet();
				sheet.replaceSync(
					"* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }",
				);
				document.adoptedStyleSheets = [sheet];
			});
			expect(await misfits(app.page)).toEqual([]);
		});
	}
});

test.describe("with larger text from the start", () => {
	test.beforeEach(async ({ app }) => {
		// Set as soon as the document has a root element, before the page draws.
		await app.page.addInitScript(() => {
			const watch = new MutationObserver(() => {
				if (!document.documentElement) return;
				document.documentElement.style.fontSize = "200%";
				watch.disconnect();
			});
			watch.observe(document, { childList: true });
		});
	});

	// The professor's five tabs are the ones that stop fitting.
	for (const path of [
		"prohome.html",
		"set.html",
		"set1.html",
		"set2.html",
		"grade.html",
	]) {
		test(`${path} opens with its own tab in view`, async ({ app }) => {
			await app.open(path);
			await app.idle();
			const bar = await app.page.locator(".tabs ul").boundingBox();
			const here = await app.page
				.locator('.tabs [aria-current="page"]')
				.boundingBox();
			if (!bar || !here) throw new Error("The page has no tab bar");
			expect(here.x).toBeGreaterThanOrEqual(bar.x - 1);
			expect(here.x + here.width).toBeLessThanOrEqual(bar.x + bar.width + 1);
		});
	}
});
