import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright-core";

const browser = await chromium.launch(process.env.CHROME_BIN
  ? { executablePath: process.env.CHROME_BIN } : { channel: "chrome" });
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 600 } });
  // Obsidian owns the scrolling element. Property Order can use a different
  // language inside it, and the dropdown reads offsetWidth from a hidden select.
  await page.setContent(`<style>
    main { box-sizing:border-box; height:400px; padding-inline:32px; overflow-y:auto; container-type:inline-size; font:20px system-ui }
    .setting-item { position:relative; display:flex; gap:8px }
    .setting-item-info { align-self:flex-start }
    .setting-item-name,.setting-item-description { overflow:hidden }
    .setting-item-control .external-link { padding-inline-end:.9em }
    .setting-item-control button { font:inherit; height:28px }
    .support { flex-direction:column; padding-inline:16px }
    .setting-item-control { display:flex; justify-content:flex-end; width:100% }
    .dropdown.is-measuring { position:absolute; visibility:hidden; width:max-content!important; max-width:none!important }
    button { white-space:nowrap }
  </style><main class="vertical-tab-content"><div class="property-order-settings-content">
    <section class="property-order-settings-panel"><div class="setting-item">
    <div class="setting-item-control"><select class="dropdown"><option>Aktuell</option></select>
    <select aria-hidden="true" tabindex="-1" class="dropdown is-measuring">
      <option>Nummern nach bekannten Schematiteln und benutzerdefinierten Nummerierungen erkennen</option>
    </select></div></div><div class="setting-item support property-order-settings-support">
    <div class="setting-item-info"><div class="setting-item-name">Eigenschaftswertvorschläge</div>
    <div class="setting-item-description">Eigenschaftswertvorschläge anpassen</div></div>
    <div class="setting-item-control"><a class="external-link" href="#guide">Benutzerhandbuch</a></div>
    </div><div class="property-order-value-behavior-add"><button>Ajouter une très longue règle de classement</button></div></section></div></main>`);
  await page.addStyleTag({ path: "styles.css" });
  for (const hostDirection of ["ltr", "rtl"]) {
    for (const pluginDirection of ["ltr", "rtl"]) {
      for (const width of [260, 320, 760]) {
        const result = await page.evaluate(({ hostDirection, pluginDirection, width }) => {
          document.documentElement.dir = hostDirection;
          const main = document.querySelector("main");
          main.style.width = width + "px";
          const content = main.querySelector(".property-order-settings-content");
          content.dir = pluginDirection;
          const panel = content.querySelector("section");
          const probe = panel.querySelector(".is-measuring");
          return {
            hostOverflow: main.scrollWidth - main.clientWidth,
            panelOverflow: panel.scrollWidth - panel.clientWidth,
            measured: probe.offsetWidth,
            contentFits: Array.from(panel.querySelectorAll(".support .setting-item-name,.support .setting-item-description,.support a,.support button")).every((element) =>
              element.scrollWidth <= element.clientWidth + 1 && element.scrollHeight <= element.clientHeight + 1 &&
              element.getBoundingClientRect().width <= element.parentElement.getBoundingClientRect().width + 1),

          };
        }, { hostDirection, pluginDirection, width });
        const description = `host ${hostDirection}, plugin ${pluginDirection}, ${width}px`;
        assert.ok(result.hostOverflow <= 1, `${description}: settings scroller overflowed by ${result.hostOverflow}px`);
        assert.ok(result.panelOverflow <= 1, `${description}: panel overflowed by ${result.panelOverflow}px`);
        assert.ok(result.contentFits, `${description}: a translated label, guide link or action is clipped`);
        assert.ok(result.measured > 320, "Host dropdown must still measure natural width");
      }
    }
  }
  // Native action rows keep the description and button beside each other.
  // A stacked support row alone cannot reveal an action shrinking to one letter.
  const actionPage = await browser.newPage({ viewport: { width: 900, height: 700 } });
  try {
    await actionPage.setContent(`<style>
      :root { --input-height:30px; --size-4-3:12px }
      * { box-sizing:border-box }
      body { margin:20px; font:14px/1.4 system-ui }
      main { container-type:inline-size }
      .setting-item { display:flex; align-items:flex-start; padding:16px; row-gap:12px; border-radius:12px; background:#f5f5f5 }
      .setting-item-info { flex:1 1 auto; min-width:0 }
      .setting-item-name { margin-bottom:4px }
      .setting-item-description { color:#555 }
      .setting-item-control { flex:1 1 auto; display:flex; align-items:center; justify-content:flex-end; gap:8px }
      button { font:inherit; padding:4px 12px; white-space:nowrap; border:1px solid #aaa; border-radius:5px }
    </style><main><div class="property-order-settings-content">
      <section class="property-order-settings-panel"><div class="setting-item mod-action">
        <div class="setting-item-info"><div class="setting-item-name">Selection frequency</div>
          <div class="setting-item-description">Counts successful value selections only while that property's suggestions, or its Custom normal section, use Selection frequency. Counts stay in this vault on this device. Clearing them does not change notes or presets.</div>
        </div><div class="setting-item-control"><button>Clear counts</button></div>
      </div></section></div></main>`);
    await actionPage.addStyleTag({ path: "styles.css" });
    for (const label of ["Clear counts", "Effacer les compteurs"]) {
      for (const direction of ["ltr", "rtl"]) {
        for (const fontSize of [14, 20]) {
          for (const width of [610, 760, 320, 260]) {
            const geometry = await actionPage.evaluate(({ label, direction, fontSize, width }) => {
              const main = document.querySelector("main");
              main.style.width = width + "px";
              main.dir = direction;
              main.style.fontSize = fontSize + "px";
              const button = main.querySelector("button");
              button.textContent = label;
              const style = getComputedStyle(button);
              const context = document.createElement("canvas").getContext("2d");
              context.font = style.font;
              const longestWord = Math.max(...label.split(/\s+/u).map((word) => context.measureText(word).width));
              const padding = parseFloat(style.paddingInlineStart) + parseFloat(style.paddingInlineEnd);
              const rect = button.getBoundingClientRect();
              const row = button.closest(".setting-item");
              return {
                buttonWidth: rect.width,
                buttonHeight: rect.height,
                minimumWordWidth: longestWord + padding,
                overflow: main.scrollWidth - main.clientWidth,
                rowOverflow: row.scrollWidth - row.clientWidth,
                labelFits: button.scrollWidth <= button.clientWidth + 1 && button.scrollHeight <= button.clientHeight + 1,
              };
            }, { label, direction, fontSize, width });
            const description = `${label}, ${direction}, ${fontSize}px type, ${width}px panel`;
            console.log(description, geometry);
            if (process.env.SETTINGS_LAYOUT_ARTIFACT_DIR && label === "Clear counts" && direction === "ltr" && fontSize === 14 && width === 610) {
              await mkdir(process.env.SETTINGS_LAYOUT_ARTIFACT_DIR, { recursive: true });
              await actionPage.screenshot({ path: join(process.env.SETTINGS_LAYOUT_ARTIFACT_DIR, "action-row.png") });
              await writeFile(join(process.env.SETTINGS_LAYOUT_ARTIFACT_DIR, "action-row.json"), JSON.stringify(geometry, null, 2) + "\n");
            }
            assert.ok(geometry.buttonWidth + 1 >= geometry.minimumWordWidth, `${description}: an action word was compressed into fragments`);
            assert.ok(geometry.overflow <= 1 && geometry.rowOverflow <= 1 && geometry.labelFits, `${description}: the action or its row overflows`);
            if (width >= 610) assert.ok(geometry.buttonHeight <= fontSize * 2.5, `${description}: a short action label should remain on one line`);
          }
        }
      }
    }
  } finally {
    await actionPage.close();
  }
  // Paging controls must meet the shared 44 × 44 CSS-pixel target on touch.
  const touchPage = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
  });
  try {
    await touchPage.setContent(`<div class="property-order-settings-tab-strip">
      <button class="property-order-settings-tab-scroll" data-direction="earlier" aria-label="Previous tabs"></button>
      <div class="property-order-settings-tabs">
        <button class="property-order-settings-tab is-active">General</button>
        <button class="property-order-settings-tab">Value order</button>
      </div>
      <button class="property-order-settings-tab-scroll" data-direction="later" aria-label="Next tabs"></button>
    </div>`);
    await touchPage.addStyleTag({ path: "styles.css" });
    const geometry = await touchPage.locator(".property-order-settings-tab-scroll").evaluateAll((buttons) => ({
      coarse: window.matchMedia("(pointer: coarse)").matches,
      bounds: buttons.map((button) => {
        const rect = button.getBoundingClientRect();
        return { width: rect.width, height: rect.height };
      }),
    }));
    assert.equal(geometry.coarse, true, "touch fixture must expose a coarse primary pointer");
    assert.equal(geometry.bounds.length, 2);
    for (const [index, rect] of geometry.bounds.entries()) {
      assert.ok(rect.width >= 44, `settings tab arrow ${index} is only ${rect.width}px wide`);
      assert.ok(rect.height >= 44, `settings tab arrow ${index} is only ${rect.height}px high`);
    }
  } finally {
    await touchPage.close();
  }

  console.log("The host scroller and settings panel fit in all four host/plugin direction combinations.");
} finally {
  await browser.close();
}
