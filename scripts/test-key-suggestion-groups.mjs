import assert from "node:assert/strict";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright-core";

const fixture = await build({
  entryPoints: ["tests/browser/key-suggestion-groups.ts"],
  alias: { obsidian: resolve("tests/mocks/obsidian.ts") },
  bundle: true, platform: "browser", write: false,
});
const browser = await chromium.launch(process.env.CHROME_BIN
  ? { executablePath: process.env.CHROME_BIN } : { channel: "chrome" });
try {
  for (const direction of ["ltr", "rtl"]) {
    const page = await browser.newPage({ viewport: { width: 480, height: 320 }, hasTouch: true });
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await page.setContent(`<main dir="${direction}">
      <div class="metadata-property">
        <div class="metadata-property-key"><input aria-label="Property name" aria-controls="key-menu"></div>
      </div>
      <div id="key-menu" class="suggestion-container mod-property-key">
        <div class="suggestion" role="listbox">
          <div class="suggestion-item is-selected" role="option"><div class="suggestion-title">rating</div></div>
          <div class="suggestion-item" role="option"><div class="suggestion-title">status</div></div>
          <div class="suggestion-item" role="option"><div class="suggestion-title">priority</div></div>
        </div>
      </div>
      <output id="committed" data-count="0"></output>
    </main><style>
      main { font: 14px system-ui; width: 240px; --font-ui-smaller: 12px; --line-height-tight: 1.2;
        --size-4-2: 8px; --size-2-2: 4px; --size-2-3: 6px }
      .suggestion-item { position: relative; padding: 8px }
    </style>`);
    await page.addStyleTag({ path: "styles.css" });
    await page.addScriptTag({ content: fixture.outputFiles[0].text });

    const editor = page.getByRole("textbox", { name: "Property name" });
    await editor.focus();
    const menu = page.getByRole("listbox");
    const headings = menu.locator(".property-order-suggestion-type-group-label");
    await headings.filter({ hasText: "Number" }).waitFor({ state: "visible", timeout: 5000 }).catch((error) => {
      assert.deepEqual(pageErrors, [], direction);
      throw error;
    });
    assert.deepEqual(await headings.allTextContents(), ["Text", "Number"], direction);
    assert.deepEqual(await menu.getByRole("option").allTextContents(), ["priority", "status", "rating"], direction);
    const selected = menu.locator(".is-selected");
    await editor.press("Home");
    assert.equal(await selected.textContent(), "priority", direction);

    const committed = page.locator("#committed");
    for (const [index, type] of ["mouse", "touch"].entries()) {
      const label = headings.nth(index);
      const hit = await label.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        const x = rect.left + rect.width / 2;
        const y = rect.top + rect.height / 2;
        const target = document.elementFromPoint(x, y);
        return {
          x, y,
          hitList: target !== null && element.parentElement.contains(target) &&
            !element.contains(target) && target.closest(".suggestion-item") === null,
          selectableText: getComputedStyle(element).userSelect !== "none",
        };
      });
      assert.ok(hit.hitList, `${direction} ${type}: the group heading covered the list's hit area`);
      assert.equal(hit.selectableText, false, `${direction} ${type}: the heading must remain display-only`);
      if (type === "mouse") await page.mouse.click(hit.x, hit.y);
      else await page.touchscreen.tap(hit.x, hit.y);
      assert.equal(await committed.getAttribute("data-count"), "0", direction);
      assert.equal(await selected.textContent(), "priority", direction);
    }

    await menu.getByRole("option", { name: "status" }).click();
    assert.equal(await editor.inputValue(), "status", direction);
    assert.equal(await committed.getAttribute("data-count"), "1", direction);
    await editor.press("ArrowDown");
    assert.equal(await selected.textContent(), "rating", direction);
    await editor.press("Enter");
    assert.equal(await editor.inputValue(), "rating", direction);
    assert.equal(await committed.getAttribute("data-count"), "2", direction);
    assert.deepEqual(pageErrors, [], direction);
    await page.close();
  }
  console.log("Key suggestion groups skip headings for pointer and keyboard selection in LTR and RTL.");
} finally {
  await browser.close();
}
