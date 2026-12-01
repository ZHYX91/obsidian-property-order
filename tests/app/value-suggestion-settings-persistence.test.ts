// @vitest-environment happy-dom

import { Notice, Setting, type App } from "obsidian";
import { Window as HappyDomWindow } from "happy-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import PropertyOrderPlugin from "../../src/app/plugin";
import { PropertyOrderSettingTab } from "../../src/app/settings-tab";
import { SUPPORTED_LOCALES } from "../../src/shared/locale-catalog";
import { createDefaultSettings } from "../../src/shared/settings";
import type { PropertyOrderSettings } from "../../src/shared/types";

interface DropdownHarness {
  onChange?: (value: string) => Promise<void> | void;
  options: Map<string, string>;
  value?: string;
}

interface ToggleHarness {
  disabled?: boolean;
  onChange?: (value: boolean) => Promise<void> | void;
  value?: boolean;
}

const dropdowns: DropdownHarness[] = [];
const toggles: ToggleHarness[] = [];
const settingTabs: PropertyOrderSettingTab[] = [];

beforeEach(() => {
  document.body.replaceChildren();
  dropdowns.length = 0;
  toggles.length = 0;

  Reflect.set(Setting.prototype, "setName", function (this: Setting) {
    return this;
  });
  Reflect.set(Setting.prototype, "setDesc", function (this: Setting) {
    return this;
  });
  Reflect.set(Setting.prototype, "setClass", function (this: Setting, className: string) {
    this.settingEl.classList.add(className);
    return this;
  });
  Reflect.set(Setting.prototype, "addDropdown", function (
    this: Setting,
    configure: (dropdown: {
      addOption(value: string, label: string): unknown;
      onChange(callback: (value: string) => Promise<void> | void): unknown;
      setValue(value: string): unknown;
    }) => void,
  ) {
    const harness: DropdownHarness = { options: new Map() };
    const dropdown = {
      addOption(value: string, label: string) {
        harness.options.set(value, label);
        return dropdown;
      },
      onChange(callback: (value: string) => Promise<void> | void) {
        harness.onChange = callback;
        return dropdown;
      },
      setValue(value: string) {
        harness.value = value;
        return dropdown;
      },
    };
    configure(dropdown);
    dropdowns.push(harness);
    return this;
  });
  Reflect.set(Setting.prototype, "addToggle", function (
    this: Setting,
    configure: (toggle: {
      onChange(callback: (value: boolean) => Promise<void> | void): unknown;
      setDisabled(value: boolean): unknown;
      setValue(value: boolean): unknown;
    }) => void,
  ) {
    const harness: ToggleHarness = {};
    const toggle = {
      setDisabled(value: boolean) {
        harness.disabled = value;
        return toggle;
      },
      onChange(callback: (value: boolean) => Promise<void> | void) {
        harness.onChange = callback;
        return toggle;
      },
      setValue(value: boolean) {
        harness.value = value;
        return toggle;
      },
    };
    configure(toggle);
    toggles.push(harness);
    return this;
  });
  Reflect.set(Setting.prototype, "addButton", function (
    this: Setting,
    configure: (button: {
      onClick(callback: () => void): unknown;
      setButtonText(value: string): unknown;
    }) => void,
  ) {
    const button = {
      onClick(_callback: () => void) {
        return button;
      },
      setButtonText(_value: string) {
        return button;
      },
    };
    configure(button);
    return this;
  });
});

afterEach(() => {
  for (const tab of settingTabs.splice(0)) tab.hide();
  vi.restoreAllMocks();
});

describe("Value suggestion settings persistence", () => {
  it("offers every UI language by its native name and saves a new language choice", async () => {
    const harness = await createHarness({ language: "zh-CN" }, "general");
    const dropdown = dropdowns.find((candidate) => candidate.options.has("auto"));
    expect([...dropdown?.options ?? []]).toEqual([
      ["auto", "跟随 Obsidian"],
      ...SUPPORTED_LOCALES.map(({ id, label }) => [id, label]),
    ]);
    expect(harness.container.querySelector<HTMLAnchorElement>(".property-order-settings-support a")?.href)
      .toBe("https://github.com/ZHYX91/obsidian-property-order/blob/main/docs/i18n/README.zh-CN.md");

    await dropdown?.onChange?.("vi-VN");

    expect(harness.plugin.propertyOrderSettings.language).toBe("vi-VN");
    expect(harness.persisted().language).toBe("vi-VN");
    expect(harness.container.querySelector('[role="tab"][aria-selected="true"]')?.textContent)
      .toBe("Chung");
    expect([...harness.container.querySelectorAll<HTMLAnchorElement>(".property-order-settings-support a")].map((link) => link.href))
      .toEqual([
        "https://github.com/ZHYX91/obsidian-property-order/blob/main/docs/i18n/README.vi-VN.md",
        "https://github.com/ZHYX91/obsidian-property-order/issues/new/choose",
      ]);
  });

  it("explains legacy modes in the UI language while preserving literal rule text", async () => {
    const rules = ["TQ_* = usage", "status=   unexpected", "name = constructor"];
    const harness = await createHarness({
      language: "zh-CN",
      valueSuggestionLegacyRules: {
        sortMode: "recent", sortOverrides: rules, pinnedValues: [],
        bottomValues: [], hiddenPatterns: [],
      },
    });
    const content = harness.container.querySelector(".property-order-legacy-value-rules")?.textContent;

    expect(content).toContain("TQ_* = usage (按包含该值的笔记数排序)");
    expect(content).toContain("status=   unexpected");
    expect(content).toContain("name = constructor");
    expect(content).not.toContain("behavior:");
    expect(harness.plugin.propertyOrderSettings.valueSuggestionLegacyRules?.sortOverrides).toEqual(rules);
    expect(harness.persisted().valueSuggestionLegacyRules?.sortOverrides).toEqual(rules);
    expect(harness.container.textContent).toContain("已归档，不再控制候选");
    expect(getDefaultBehaviorDropdown()).toBeDefined();
    await getDefaultBehaviorDropdown().onChange?.("name");
    expect(harness.persisted().valueSuggestionDefaultBehavior).toBe("name");
    expect(harness.persisted().valueSuggestionLegacyRules?.sortOverrides).toEqual(rules);
  });

  it("scopes Arabic direction to plugin settings and restores LTR after a language change", async () => {
    const harness = await createHarness({ language: "ar" }, "general");
    const hostDirection = harness.container.getAttribute("dir");
    const content = harness.container.querySelector<HTMLElement>(".property-order-settings-content");
    expect(content?.lang).toBe("ar");
    expect(content?.dir).toBe("rtl");

    const active = harness.container.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    active?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    const next = harness.container.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    expect(next?.dataset.tabId).toBe("valueDrag");
    expect(document.activeElement).toBe(next);
    next?.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true }));

    const language = dropdowns.filter((candidate) => candidate.options.has("auto")).at(-1);
    await language?.onChange?.("en");

    const restored = harness.container.querySelector<HTMLElement>(".property-order-settings-content");
    expect(restored?.lang).toBe("en");
    expect(restored?.dir).toBe("ltr");
    expect(harness.persisted().language).toBe("en");
    expect(harness.container.getAttribute("dir")).toBe(hostDirection);
  });

  it("persists consecutive default behavior changes on one rendered page", async () => {
    const harness = await createHarness();
    const dropdown = getDefaultBehaviorDropdown();

    await dropdown.onChange?.("name");
    await dropdown.onChange?.("none");

    expect(harness.plugin.propertyOrderSettings.valueSuggestionDefaultBehavior).toBe("none");
    expect(harness.persisted().valueSuggestionDefaultBehavior).toBe("none");
  });

  it("persists a default behavior change after a rule-card save replaces runtime settings", async () => {
    const harness = await createHarness();
    const dropdown = getDefaultBehaviorDropdown();
    const beforeCardSave = harness.plugin.propertyOrderSettings;

    await addNameRule(harness.container, harness.persisted);
    expect(harness.plugin.propertyOrderSettings).not.toBe(beforeCardSave);

    await dropdown.onChange?.("frequency");

    expect(harness.plugin.propertyOrderSettings.valueSuggestionDefaultBehavior).toBe("frequency");
    expect(harness.persisted().valueSuggestionDefaultBehavior).toBe("frequency");
  });

  it("persists disabling value suggestions after a rule-card save", async () => {
    const harness = await createHarness();
    const toggle = toggles[0];

    await addNameRule(harness.container, harness.persisted);
    await toggle?.onChange?.(false);

    expect(harness.plugin.propertyOrderSettings.enableNativeValueSuggestionOrder).toBe(false);
    expect(harness.persisted().enableNativeValueSuggestionOrder).toBe(false);
  });

  it.each([["pinned", "⇧"], ["bottom", "⇩"]] as const)(
    "keeps keyboard focus on the same candidate as it moves to %s and back",
    async (placement, moveAction) => {
      const { container, persisted } = await createHarness({
        valueSuggestionPropertyAssignments: [{ behavior: "custom", propertyKey: "status" }],
        valueSuggestionCustomOrders: [{
          propertyKey: "status", middleSortMode: "native",
          middleValues: ["active", "cancelled"], pinnedValues: ["planned"], bottomValues: ["deferred"],
        }],
      });
      const draft = () => container.querySelector<HTMLInputElement>('.is-pinned .property-order-custom-value-add input')!;
      draft().value = "Keep this input";
      draft().setSelectionRange(2, 8, "backward");
      const row = (section: string) =>
        Array.from(container.querySelectorAll<HTMLElement>(`.is-${section} .property-order-custom-value-item`))
          .find((item) => item.querySelector(".property-order-custom-value-label")?.textContent === "cancelled")!;
      for (const [source, action, destination] of [["middle", moveAction, placement], [placement, "↔", "middle"]] as const) {
        const control = Array.from(row(source).querySelectorAll("button")).find((button) => button.textContent === action)!;
        control.focus();
        control.click();
        await vi.waitFor(() => expect(persisted().valueSuggestionCustomOrders[0]?.[`${destination}Values`]).toContain("cancelled"));
        const enabled = Array.from(row(destination).querySelectorAll("button:not(:disabled)"));
        expect(enabled).toContain(document.activeElement);
        expect(draft().value).toBe("Keep this input");
        expect([draft().selectionStart, draft().selectionEnd, draft().selectionDirection]).toEqual([2, 8, "backward"]);
      }
    },
  );

  it("restores the focused candidate when Obsidian adopts the settings tab into a popout", async () => {
    const { container, persisted } = await createHarness({
      valueSuggestionPropertyAssignments: [{ behavior: "custom", propertyKey: "status" }],
      valueSuggestionCustomOrders: [{
        propertyKey: "status", middleSortMode: "native", middleValues: ["cancelled"], pinnedValues: [], bottomValues: [],
      }],
    });
    const popout = new HappyDomWindow();
    try {
      // Happy DOM shares HTMLElement across windows. Chromium gives the popout
      // a different constructor while adopted controls keep their opener's prototype.
      Object.defineProperty(popout, "HTMLElement", { value: class extends HTMLElement {} });
      const popupDocument = popout.document as unknown as Document;
      popupDocument.body.appendChild(container);
      const pin = container.querySelector<HTMLButtonElement>('.is-middle [data-settings-focus="candidate:cancelled:⇧"]')!;
      pin.focus();
      expect(popupDocument.activeElement).toBe(pin);
      expect(pin).not.toBeInstanceOf(popout.HTMLElement);
      pin.click();
      await vi.waitFor(() => expect(persisted().valueSuggestionCustomOrders[0]?.pinnedValues).toEqual(["cancelled"]));
      const undoMove = container.querySelector('.is-pinned [data-settings-focus="candidate:cancelled:↔"]');
      expect(popupDocument.activeElement).toBe(undoMove);
    } finally {
      popout.close();
    }
  });

  it.each([["pinned", "bottom"], ["bottom", "pinned"]])(
    "submitting a %s preset retains the unsubmitted %s draft in the mounted settings page",
    async (placement, other) => {
      const { container, persisted } = await createHarness({
        valueSuggestionPropertyAssignments: [{ behavior: "custom", propertyKey: "status" }],
      });
      const field = (section: string) =>
        container.querySelector<HTMLInputElement>(`[data-settings-focus="custom-add:${section}:status"]`)!;
      field(other).value = "Review next week";
      field(other).setSelectionRange(2, 7, "backward");
      field(placement).value = "Ready";
      field(placement).focus();
      field(placement).dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      await vi.waitFor(() => {
        const order = persisted().valueSuggestionCustomOrders[0];
        expect(placement === "pinned" ? order?.pinnedValues : order?.bottomValues).toEqual(["Ready"]);
      });
      expect(field(placement).value).toBe("");
      expect(field(other).value).toBe("Review next week");
      expect([field(other).selectionStart, field(other).selectionEnd, field(other).selectionDirection])
        .toEqual([2, 7, "backward"]);
      expect(document.activeElement).toBe(field(placement));
    },
  );

  it("keeps pending preset and new-card drafts, focus and selection across an external refresh", async () => {
    const harness = await createHarness({
      valueSuggestionPropertyAssignments: [{ propertyKey: "status", behavior: "custom" }],
    });
    vi.mocked(harness.plugin.saveData).mockClear();
    const addCard = harness.container.querySelector<HTMLSelectElement>(".property-order-value-behavior-add select")!;
    addCard.value = "name";
    addCard.parentElement!.querySelector("button")!.click();
    const getRuleInput = () => harness.container.querySelector<HTMLInputElement>('[data-settings-focus="add:name"]')!;
    getRuleInput().value = "owner";
    const getPresetInput = () => harness.container.querySelector<HTMLInputElement>(".is-pinned .property-order-custom-value-add input")!;
    const originalInput = getPresetInput();
    getPresetInput().value = "Needs review";
    getPresetInput().focus();
    getPresetInput().setSelectionRange(2, 6, "backward");

    vi.mocked(harness.plugin.loadData).mockResolvedValue({ ...harness.persisted(), showDiagnostics: true });
    await harness.plugin.onExternalSettingsChange();
    expect(harness.plugin.propertyOrderSettings.showDiagnostics).toBe(true);
    expect(getPresetInput()).toBe(originalInput);

    vi.mocked(harness.plugin.loadData).mockResolvedValue({ ...harness.persisted(), valueSuggestionDefaultBehavior: "name" });
    await harness.plugin.onExternalSettingsChange();
    expect(getPresetInput()).not.toBe(originalInput);
    expect(getRuleInput().value).toBe("owner");
    expect(getPresetInput().value).toBe("Needs review");
    expect(document.activeElement).toBe(getPresetInput());
    expect([getPresetInput().selectionStart, getPresetInput().selectionEnd, getPresetInput().selectionDirection])
      .toEqual([2, 6, "backward"]);
    expect(harness.plugin.saveData).not.toHaveBeenCalled();

    vi.mocked(harness.plugin.loadData).mockResolvedValue({
      ...harness.persisted(),
      valueSuggestionPropertyAssignments: [{ propertyKey: "priority", behavior: "custom" }],
    });
    await harness.plugin.onExternalSettingsChange();
    expect(getPresetInput().value).toBe("");
    expect(document.activeElement).not.toBe(getPresetInput());
  });

  it("keeps a synced preset discovered during a save when the same page edits another property twice", async () => {
    const harness = await createHarness({
      valueSuggestionPropertyAssignments: [{ behavior: "custom", propertyKey: "status" }],
    });
    const externalOrder = {
      bottomValues: [], middleSortMode: "native" as const, middleValues: [], pinnedValues: ["high"], propertyKey: "priority",
    };
    vi.mocked(harness.plugin.loadData).mockResolvedValueOnce({
      ...harness.persisted(), valueSuggestionCustomOrders: [externalOrder],
    });
    const add = (value: string) => {
      const row = harness.container.querySelector<HTMLElement>(".is-pinned .property-order-custom-value-add")!;
      row.querySelector("input")!.value = value;
      row.querySelector("button")!.click();
    };
    add("first");
    await vi.waitFor(() => expect(harness.plugin.propertyOrderSettings.valueSuggestionCustomOrders).toContainEqual(externalOrder));
    add("second");
    await vi.waitFor(() => expect(harness.persisted().valueSuggestionCustomOrders).toEqual([
      externalOrder, { ...externalOrder, pinnedValues: ["first", "second"], propertyKey: "status" },
    ]));
  });

  it("audit regression: toggling value suggestions preserves the current preset draft", async () => {
    const harness = await createHarness({
      valueSuggestionPropertyAssignments: [{ propertyKey: "status", behavior: "custom" }],
    });
    const getField = () => harness.container.querySelector<HTMLInputElement>(
      ".is-pinned .property-order-custom-value-add input",
    )!;
    const draft = getField();
    draft.value = "Needs review";
    draft.focus();
    draft.setSelectionRange(2, 7, "backward");
    draft.dispatchEvent(new Event("input", { bubbles: true }));

    await toggles[0]!.onChange!(false);

    expect(getField()).toBe(draft);
    expect(document.activeElement).toBe(draft);
    expect([draft.selectionStart, draft.selectionEnd, draft.selectionDirection]).toEqual([2, 7, "backward"]);
    expect(getField().value).toBe("Needs review");
    expect(harness.persisted().enableNativeValueSuggestionOrder).toBe(false);
    expect(harness.persisted().valueSuggestionCustomOrders).toEqual([]);
  });

  it.each([false, true])("preserves a later draft when a toggle save finishes (failure: %s)", async (fails) => {
    const harness = await createHarness();
    await addNameRule(harness.container, harness.persisted);
    let finishSave: (() => void) | undefined;
    const saveGate = new Promise<void>((resolve) => { finishSave = resolve; });
    const originalSave = vi.mocked(harness.plugin.saveData).getMockImplementation();
    vi.mocked(harness.plugin.saveData).mockImplementationOnce(async (value) => {
      await saveGate;
      if (fails) throw new Error("storage unavailable");
      await originalSave?.(value);
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const pending = toggles[0]?.onChange?.(false);
    const draft = harness.container.querySelector<HTMLInputElement>(".property-order-value-behavior-input");
    if (draft == null) throw new Error("Expected the rule input after toggling.");
    draft.value = "unfinished owner";
    draft.focus();
    draft.setSelectionRange(3, 9);
    finishSave?.();
    await pending;

    expect(harness.container.querySelector(".property-order-value-behavior-input")).toBe(draft);
    expect(draft.value).toBe("unfinished owner");
    expect(document.activeElement).toBe(draft);
    expect([draft.selectionStart, draft.selectionEnd]).toEqual([3, 9]);
    expect(harness.plugin.propertyOrderSettings.enableNativeValueSuggestionOrder).toBe(false);
    const status = harness.container.querySelector<HTMLElement>(".property-order-settings-save-status");
    expect(status?.hidden).toBe(!fails);
    if (fails) {
      expect(status?.getAttribute("role")).toBe("alert");
      expect(status?.querySelector("button")?.textContent).toBe("Retry save");
      const mockNotice = Notice as typeof Notice & { messages: string[] };
      expect(mockNotice.messages.at(-1)).toBe("Property Order: failed to save settings. Try again.");
      status?.querySelector<HTMLButtonElement>("button")?.click();
      await vi.waitFor(() => expect(status?.hidden).toBe(true));
      expect(draft.value).toBe("unfinished owner");
      expect(harness.persisted().enableNativeValueSuggestionOrder).toBe(false);
    }
  });
});

async function createHarness(
  initialSettings: Partial<PropertyOrderSettings> = {},
  activeTab: "general" | "valueSuggestions" = "valueSuggestions",
): Promise<{
  container: HTMLElement;
  persisted(): PropertyOrderSettings;
  plugin: PropertyOrderPlugin;
}> {
  const app = {
    metadataCache: {
      getFileCache: vi.fn(),
    },
    vault: {
      getMarkdownFiles: vi.fn(() => []),
    },
    workspace: {
      containerEl: document.createElement("div"),
      iterateAllLeaves: vi.fn(),
    },
  } as unknown as App;
  const plugin = new (PropertyOrderPlugin as unknown as new () => PropertyOrderPlugin)();
  plugin.app = app;

  let persisted = createDefaultSettings();
  persisted.enableNativeValueSuggestionOrder = true;
  Object.assign(persisted, initialSettings);
  vi.spyOn(plugin, "loadData").mockImplementation(async () => cloneSettings(persisted));
  vi.spyOn(plugin, "saveData").mockImplementation(async (value: unknown) => {
    persisted = cloneSettings(value as PropertyOrderSettings);
  });
  await plugin.loadSettings();

  const settingTab = new PropertyOrderSettingTab(app, plugin);
  settingTabs.push(settingTab);
  Reflect.set(plugin, "settingTab", settingTab);
  Reflect.set(settingTab.containerEl, "empty", function (this: HTMLElement) {
    this.replaceChildren();
  });
  document.body.appendChild(settingTab.containerEl);
  Reflect.set(settingTab, "activeTab", activeTab);
  settingTab.display();

  return {
    container: settingTab.containerEl,
    persisted: () => persisted,
    plugin,
  };
}

function getDefaultBehaviorDropdown(): DropdownHarness {
  const dropdown = dropdowns.find(
    (candidate) =>
      candidate.options.has("native") &&
      candidate.options.has("frequency") &&
      candidate.options.has("note-count") &&
      candidate.options.has("none"),
  );
  if (dropdown == null || dropdown.onChange == null) {
    throw new Error("Expected the value-suggestion default behavior dropdown.");
  }
  return dropdown;
}

async function addNameRule(
  container: HTMLElement,
  getPersisted: () => PropertyOrderSettings,
): Promise<void> {
  const addRow = container.querySelector<HTMLElement>(".property-order-value-behavior-add");
  const choice = addRow?.querySelector<HTMLSelectElement>("select");
  const addCard = addRow?.querySelector<HTMLButtonElement>("button");
  if (choice == null || addCard == null) {
    throw new Error("Expected the add-rule-card controls.");
  }

  choice.value = "name";
  addCard.click();
  const card = container.querySelector<HTMLElement>('[data-behavior="name"]');
  const input = card?.querySelector<HTMLInputElement>(".property-order-value-behavior-input");
  const add = card?.querySelector<HTMLButtonElement>(".property-order-value-behavior-add button");
  if (input == null || add == null) {
    throw new Error("Expected the name rule card add controls.");
  }

  input.value = "status";
  add.click();
  await vi.waitFor(() => {
    expect(getPersisted().valueSuggestionPropertyAssignments).toContainEqual({
      behavior: "name",
      propertyKey: "status",
    });
  });
}

function cloneSettings(settings: PropertyOrderSettings): PropertyOrderSettings {
  return JSON.parse(JSON.stringify(settings)) as PropertyOrderSettings;
}
