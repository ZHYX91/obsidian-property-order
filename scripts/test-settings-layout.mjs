import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { SUPPORTED_LOCALES } from "../src/shared/locale-catalog.ts";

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
  // The public key-rule editors have a native textarea and a name input in one
  // row. Merely checking overflow misses an explanation squeezed to a few pixels.
  const rulePage = await browser.newPage({ viewport: { width: 900, height: 1400 } });
  try {
    await rulePage.setContent(`<style>
      :root { --input-height:30px; --size-4-3:12px; --size-2-2:8px }
      * { box-sizing:border-box }
      body { margin:20px; font:14px/1.4 system-ui }
      main { container-type:inline-size }
      .setting-item { display:flex; align-items:center; padding:16px; gap:12px; margin-bottom:12px; border-radius:12px; background:#f5f5f5 }
      .setting-item-info { flex:1 1 auto; min-width:0; margin-inline-end:16px }
      .setting-item-name { margin-bottom:4px }
      .setting-item-description { color:#555 }
      .setting-item-control { flex:1 1 auto; display:flex; align-items:center; justify-content:flex-end; gap:8px }
      textarea,input { font:inherit; padding:8px; border:1px solid #aaa; border-radius:5px }
    </style><main><div class="property-order-settings-content">
      <section class="property-order-settings-panel"></section></div></main>`);
    await rulePage.evaluate(() => {
      const panel = document.querySelector("section");
      for (const key of ["pinned", "bottom", "hidden", "ruleDiagnostic"]) {
        const row = document.createElement("div");
        row.className = `setting-item property-order-${key === "ruleDiagnostic" ? "rule-diagnostic" : "key-list"}-setting`;
        row.dataset.rule = key;
        const info = document.createElement("div");
        info.className = "setting-item-info";
        for (const className of ["setting-item-name", "setting-item-description"]) {
          const text = document.createElement("div");
          text.className = className;
          info.append(text);
        }
        const controls = document.createElement("div");
        controls.className = "setting-item-control";
        row.append(info, controls);
        if (key !== "ruleDiagnostic") {
          const textarea = document.createElement("textarea");
          textarea.rows = 5;
          textarea.cols = 32;
          textarea.className = "property-order-key-list-input";
          controls.append(textarea);
        }
        const input = document.createElement("input");
        input.type = "text";
        input.className = key === "ruleDiagnostic"
          ? "property-order-rule-diagnostic-input" : "property-order-property-name-input";
        controls.append(input);
        panel.append(row);
      }
    });
    await rulePage.addStyleTag({ path: "styles.css" });
    const observations = [];
    const locales = ["de-DE", ...SUPPORTED_LOCALES.map(({ id }) => id).filter((id) => id !== "de-DE")];
    for (const locale of locales) {
      const { default: translations } = await import(new URL(`../src/shared/locales/${locale}.ts`, import.meta.url));
      for (const direction of ["ltr", "rtl"]) {
        for (const fontSize of [14, 20]) {
          for (const width of [610, 760, 320, 260]) {
            const rows = await rulePage.evaluate(({ translations, direction, fontSize, width }) => {
              const main = document.querySelector("main");
              main.style.width = width + "px";
              main.dir = direction;
              main.style.fontSize = fontSize + "px";
              return Array.from(main.querySelectorAll(".setting-item"), (row) => {
                const name = row.querySelector(".setting-item-name");
                name.textContent = translations[`settings.keyOrder.${row.dataset.rule}.name`];
                row.querySelector(".setting-item-description").textContent = translations[`settings.keyOrder.${row.dataset.rule}.desc`];
                const input = row.querySelector("input");
                input.placeholder = translations[`settings.keyOrder.${row.dataset.rule === "ruleDiagnostic" ? "ruleDiagnostic" : "addExisting"}.placeholder`];
                const bounds = row.getBoundingClientRect();
                const style = getComputedStyle(row);
                const left = bounds.left + parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth);
                const right = bounds.right - parseFloat(style.paddingRight) - parseFloat(style.borderRightWidth);
                const info = row.querySelector(".setting-item-info");
                const fields = Array.from(row.querySelectorAll("textarea,input"), (field) => {
                  const rect = field.getBoundingClientRect();
                  const fieldStyle = getComputedStyle(field);
                  const lines = field instanceof HTMLTextAreaElement ? field.rows : 1;
                  const maximumNaturalHeight = lines * parseFloat(fieldStyle.lineHeight)
                    + parseFloat(fieldStyle.paddingTop) + parseFloat(fieldStyle.paddingBottom)
                    + parseFloat(fieldStyle.borderTopWidth) + parseFloat(fieldStyle.borderBottomWidth);
                  return { width: rect.width, height: rect.height, maximumNaturalHeight, inside: rect.left >= left - 1 && rect.right <= right + 1 };
                });
                return {
                  key: row.dataset.rule,
                  infoWidth: info.getBoundingClientRect().width,
                  minimumReadableWidth: Math.min(right - left, 12 * parseFloat(getComputedStyle(name).fontSize)),
                  fields,
                  infoFits: info.scrollWidth <= info.clientWidth + 1 && info.scrollHeight <= info.clientHeight + 1,
                  overflow: row.scrollWidth - row.clientWidth,
                };
              });
            }, { translations, direction, fontSize, width });
            const observation = { locale, direction, fontSize, width, rows };
            observations.push(observation);
            if (process.env.SETTINGS_LAYOUT_ARTIFACT_DIR && locale === "de-DE" && direction === "ltr" && fontSize === 14 && [610, 260].includes(width)) {
              await mkdir(process.env.SETTINGS_LAYOUT_ARTIFACT_DIR, { recursive: true });
              await rulePage.screenshot({ path: join(process.env.SETTINGS_LAYOUT_ARTIFACT_DIR, `key-rule-${width}.png`), fullPage: true });
              await writeFile(join(process.env.SETTINGS_LAYOUT_ARTIFACT_DIR, `key-rule-${width}.json`), JSON.stringify(observation, null, 2) + "\n");
            }
            for (const row of rows) {
              const description = `${locale}, ${direction}, ${fontSize}px type, ${width}px panel, ${row.key}`;
              assert.ok(row.infoWidth >= row.minimumReadableWidth - 2, `${description}: explanation shrank to ${row.infoWidth}px (needs ${row.minimumReadableWidth}px)`);
              assert.ok(row.infoFits && row.overflow <= 1 && row.fields.every(({ inside }) => inside), `${description}: explanation or input leaves its row`);
              assert.ok(row.fields.every(({ width: fieldWidth }) => fieldWidth >= Math.min(width - 32, 12 * fontSize) - 2), `${description}: input became too narrow to edit`);
              assert.ok(row.fields.every(({ height, maximumNaturalHeight }) => height <= maximumNaturalHeight + 1), `${description}: wrapping controls stretched an input vertically`);
            }
          }
        }
      }
    }
    const textarea = rulePage.locator('[data-rule="pinned"] textarea');
    const draft = "status\nproject-*\nテスト";
    await textarea.fill(draft);
    await rulePage.locator("main").evaluate((main) => { main.style.width = "760px"; main.dir = "ltr"; });
    assert.equal(await textarea.inputValue(), draft, "resizing and changing direction must preserve the rule draft");
    await textarea.focus();
    await rulePage.keyboard.press("Tab");
    assert.equal(await rulePage.locator('[data-rule="pinned"] input').evaluate((input) => input === document.activeElement), true, "Tab must move from the rule textarea to its name input");
    if (process.env.SETTINGS_LAYOUT_ARTIFACT_DIR) {
      await writeFile(join(process.env.SETTINGS_LAYOUT_ARTIFACT_DIR, "key-rule-matrix.json"), JSON.stringify(observations, null, 2) + "\n");
    }
    console.log(`Key-rule explanations and inputs remain readable in ${observations.length} language/direction/font/width combinations; draft and Tab order are preserved.`);
  } finally {
    await rulePage.close();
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
