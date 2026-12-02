// @vitest-environment happy-dom

import { MarkdownView, Notice, Platform, type Command } from "obsidian";
import { beforeEach, describe, expect, it, vi } from "vitest";

import PropertyOrderPlugin, {
  VALUE_DRAG_ENABLED_CLASS,
} from "../../src/app/plugin";
import { KeySuggestionOrderController } from "../../src/features/key-order/key-suggestion-controller";
import { PropertyValueOrderController } from "../../src/features/value-order/value-drag-controller";
import { CURRENT_SETTINGS_SCHEMA_VERSION, createDefaultSettings, normalizeSettings } from "../../src/shared/settings";

const MockNotice = Notice as typeof Notice & { messages: string[] };

function createPlugin(storedSettings: unknown): {
  loadData: ReturnType<typeof vi.fn>;
  plugin: PropertyOrderPlugin;
  saveData: ReturnType<typeof vi.fn>;
} {
  const plugin = new (PropertyOrderPlugin as unknown as new () => PropertyOrderPlugin)();
  (plugin as unknown as { app: unknown }).app = {
    workspace: {
      containerEl: document.createElement("div"),
      iterateAllLeaves: vi.fn(),
      offref: vi.fn(),
      on: vi.fn(() => ({})),
    },
    metadataCache: {
      offref: vi.fn(),
      on: vi.fn(() => ({})),
    },
  };
  const loadData = vi.spyOn(plugin, "loadData").mockResolvedValue(storedSettings);
  const saveData = vi.spyOn(plugin, "saveData").mockResolvedValue();
  return { loadData, plugin, saveData };
}

function expectPersistedBaseline(plugin: PropertyOrderPlugin, storedSettings: unknown): void {
  expect((plugin as unknown as {
    persistedSettingsBaseline: ReturnType<typeof createDefaultSettings>;
  }).persistedSettingsBaseline).toEqual(normalizeSettings(storedSettings));
}

beforeEach(() => {
  document.body.className = "";
  MockNotice.messages.length = 0;
  Platform.isMobileApp = false;
});

describe("PropertyOrderPlugin settings persistence", () => {
  it("delegates recent-history clearing and reports whether it persisted", () => {
    const { plugin } = createPlugin(createDefaultSettings());
    const clearRecentPropertyKeys = vi.fn(() => false);
    (
      plugin as unknown as {
        keySuggestionOrderController: { clearRecentPropertyKeys(): boolean };
      }
    ).keySuggestionOrderController = { clearRecentPropertyKeys };

    expect(plugin.clearRecentPropertyKeys()).toBe(false);
    expect(clearRecentPropertyKeys).toHaveBeenCalledOnce();
  });

  it("does not register controllers after unloading during async settings load", async () => {
    const { plugin } = createPlugin(createDefaultSettings());
    let resolveLoad!: (value: unknown) => void;
    vi.spyOn(plugin, "loadData").mockImplementation(
      () =>
        new Promise<unknown>((resolve) => {
          resolveLoad = resolve;
        }),
    );
    const workspaceOn = (
      plugin.app.workspace as unknown as { on: ReturnType<typeof vi.fn> }
    ).on;

    expect(plugin.onload()).toBeUndefined();
    await vi.waitFor(() => expect(resolveLoad).toBeTypeOf("function"));
    plugin.onunload();
    resolveLoad(createDefaultSettings());
    await new Promise((resolve) => window.setTimeout(resolve, 0));

    expect(workspaceOn).not.toHaveBeenCalled();
    expect(document.body.className).toBe("");
    expect(
      (plugin as unknown as { trackedDocuments: Set<Document> }).trackedDocuments.size,
    ).toBe(0);
  });

  it("continues initialization when migrated settings cannot be persisted", async () => {
    const { plugin, saveData } = createPlugin({ schemaVersion: 0 });
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    saveData
      .mockRejectedValueOnce(new Error("disk unavailable"))
      .mockResolvedValueOnce(undefined);
    const workspaceOn = (
      plugin.app.workspace as unknown as { on: ReturnType<typeof vi.fn> }
    ).on;

    plugin.onload();

    await vi.waitFor(() => expect(workspaceOn).toHaveBeenCalled());
    expect(plugin.hasPendingSettingsSave()).toBe(true);
    expect(MockNotice.messages).toEqual([
      "Property Order: failed to save settings. Try again.",
    ]);

    await expect(plugin.saveSettings()).resolves.toBeUndefined();
    expect(plugin.hasPendingSettingsSave()).toBe(false);
    expect(saveData).toHaveBeenCalledTimes(2);
    error.mockRestore();
    plugin.onunload();
  });

  it.each([
    [CURRENT_SETTINGS_SCHEMA_VERSION - 1, CURRENT_SETTINGS_SCHEMA_VERSION],
    [CURRENT_SETTINGS_SCHEMA_VERSION - 1, 999],
    [CURRENT_SETTINGS_SCHEMA_VERSION, CURRENT_SETTINGS_SCHEMA_VERSION],
  ])("keeps external schema %i → %i settings during actual onload", async (initialSchema, externalSchema) => {
    const initialSettings = {
      ...createDefaultSettings(),
      schemaVersion: initialSchema,
      language: "en",
      pinnedPropertyKeys: ["old"],
    };
    const externalSettings = {
      ...createDefaultSettings(),
      schemaVersion: externalSchema,
      language: "zh-CN",
      pinnedPropertyKeys: ["new"],
      ...(externalSchema === 999 ? { futureOption: { mode: "keep" } } : {}),
    };
    let storedSettings: unknown = initialSettings;
    const { loadData, plugin, saveData } = createPlugin(initialSettings);
    let releaseInitialRead!: (value: unknown) => void;
    loadData.mockImplementationOnce(() => new Promise((resolve) => {
      releaseInitialRead = resolve;
    })).mockImplementation(async () => structuredClone(storedSettings));
    saveData.mockImplementation(async (value: unknown) => {
      storedSettings = structuredClone(value);
    });
    const addSettingTab = vi.spyOn(plugin, "addSettingTab");

    expect(plugin.onload()).toBeUndefined();
    await vi.waitFor(() => expect(releaseInitialRead).toBeTypeOf("function"));
    storedSettings = externalSettings;
    const externalReload = plugin.onExternalSettingsChange();
    releaseInitialRead(initialSettings);
    await externalReload;
    await vi.waitFor(() => expect(addSettingTab).toHaveBeenCalledOnce());

    expect(saveData).not.toHaveBeenCalled();
    expect(storedSettings).toEqual(externalSettings);
    expect(plugin.propertyOrderSettings).toEqual(normalizeSettings(externalSettings));
    expectPersistedBaseline(plugin, externalSettings);
    expect(plugin.hasPendingSettingsSave()).toBe(false);
    plugin.onunload();
  });

  it("migrates once and reloads external settings after initialization without rewriting them", async () => {
    const initialSettings = { ...createDefaultSettings(), schemaVersion: 6, language: "en" };
    let storedSettings: unknown = initialSettings;
    const { loadData, plugin, saveData } = createPlugin(initialSettings);
    loadData.mockImplementation(async () => structuredClone(storedSettings));
    saveData.mockImplementation(async (value: unknown) => {
      storedSettings = structuredClone(value);
    });
    const addSettingTab = vi.spyOn(plugin, "addSettingTab");

    plugin.onload();
    await vi.waitFor(() => expect(addSettingTab).toHaveBeenCalledOnce());

    expect(saveData).toHaveBeenCalledOnce();
    expect(storedSettings).toEqual(normalizeSettings(initialSettings));
    expect(plugin.propertyOrderSettings).toEqual(storedSettings);
    expectPersistedBaseline(plugin, storedSettings);
    expect(plugin.hasPendingSettingsSave()).toBe(false);

    const externalSettings = { ...createDefaultSettings(), language: "zh-CN", pinnedPropertyKeys: ["new"] };
    storedSettings = externalSettings;
    await plugin.onExternalSettingsChange();

    expect(saveData).toHaveBeenCalledOnce();
    expect(storedSettings).toEqual(externalSettings);
    expect(plugin.propertyOrderSettings).toEqual(externalSettings);
    expectPersistedBaseline(plugin, externalSettings);
    expect(plugin.hasPendingSettingsSave()).toBe(false);
    plugin.onunload();
  });

  it("keeps post-initialization external reads ordered without starting a migration", async () => {
    const initialSettings = createDefaultSettings();
    const { loadData, plugin, saveData } = createPlugin(initialSettings);
    const addSettingTab = vi.spyOn(plugin, "addSettingTab");
    plugin.onload();
    await vi.waitFor(() => expect(addSettingTab).toHaveBeenCalledOnce());
    const olderExternal = { ...initialSettings, schemaVersion: 6, language: "en" };
    const newerExternal = { ...initialSettings, language: "zh-CN", pinnedPropertyKeys: ["new"] };
    let releaseOlderRead!: (value: unknown) => void;
    loadData.mockImplementationOnce(() => new Promise((resolve) => {
      releaseOlderRead = resolve;
    })).mockResolvedValue(newerExternal);

    const olderReload = plugin.onExternalSettingsChange();
    await vi.waitFor(() => expect(releaseOlderRead).toBeTypeOf("function"));
    const newerReload = plugin.onExternalSettingsChange();
    releaseOlderRead(olderExternal);
    await Promise.all([olderReload, newerReload]);

    expect(saveData).not.toHaveBeenCalled();
    expect(plugin.propertyOrderSettings).toEqual(newerExternal);
    expectPersistedBaseline(plugin, newerExternal);
    expect(plugin.hasPendingSettingsSave()).toBe(false);
    plugin.onunload();
  });

  it("preserves local edits and future fields when an explicit save queues during migration", async () => {
    const initialSettings = { ...createDefaultSettings(), schemaVersion: 6, language: "en" };
    const futureSettings = {
      ...createDefaultSettings(),
      schemaVersion: 999,
      language: "zh-CN",
      pinnedPropertyKeys: ["new"],
      futureOption: { mode: "keep" },
    };
    let storedSettings: unknown = initialSettings;
    const { loadData, plugin, saveData } = createPlugin(initialSettings);
    let releaseMigrationRead!: (value: unknown) => void;
    loadData.mockResolvedValueOnce(initialSettings)
      .mockImplementationOnce(() => new Promise((resolve) => {
        releaseMigrationRead = resolve;
      })).mockImplementation(async () => structuredClone(storedSettings));
    saveData.mockImplementation(async (value: unknown) => {
      storedSettings = structuredClone(value);
    });
    const addSettingTab = vi.spyOn(plugin, "addSettingTab");

    plugin.onload();
    await vi.waitFor(() => expect(releaseMigrationRead).toBeTypeOf("function"));
    storedSettings = futureSettings;
    plugin.propertyOrderSettings.language = "ja-JP";
    plugin.propertyOrderSettings.showDiagnostics = true;
    const explicitSave = plugin.saveSettings();
    releaseMigrationRead(futureSettings);
    await explicitSave;
    await vi.waitFor(() => expect(addSettingTab).toHaveBeenCalledOnce());

    const expectedSettings = { ...futureSettings, language: "ja-JP", showDiagnostics: true };
    expect(saveData).toHaveBeenCalledOnce();
    expect(storedSettings).toEqual(expectedSettings);
    expect(plugin.propertyOrderSettings).toEqual(normalizeSettings(expectedSettings));
    expectPersistedBaseline(plugin, expectedSettings);
    expect(plugin.hasPendingSettingsSave()).toBe(false);
    plugin.onunload();
  });

  it("does not start a migration write after unloading during its fresh read", async () => {
    const initialSettings = { ...createDefaultSettings(), schemaVersion: 6 };
    const { loadData, plugin, saveData } = createPlugin(initialSettings);
    let releaseMigrationRead!: (value: unknown) => void;
    loadData.mockResolvedValueOnce(initialSettings)
      .mockImplementationOnce(() => new Promise((resolve) => {
        releaseMigrationRead = resolve;
      }));
    const addSettingTab = vi.spyOn(plugin, "addSettingTab");

    plugin.onload();
    await vi.waitFor(() => expect(releaseMigrationRead).toBeTypeOf("function"));
    plugin.onunload();
    releaseMigrationRead(initialSettings);
    await new Promise((resolve) => window.setTimeout(resolve, 0));

    expect(saveData).not.toHaveBeenCalled();
    expect(addSettingTab).not.toHaveBeenCalled();
    expect(document.body.classList.contains(VALUE_DRAG_ENABLED_CLASS)).toBe(false);
    expect(plugin.hasPendingSettingsSave()).toBe(false);
    expect(MockNotice.messages).toEqual([]);
  });

  it("does not resume initialization after unloading during migration persistence", async () => {
    const { plugin, saveData } = createPlugin({ schemaVersion: 0 });
    let resolveSave!: () => void;
    saveData.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveSave = resolve;
        }),
    );
    const workspaceOn = (
      plugin.app.workspace as unknown as { on: ReturnType<typeof vi.fn> }
    ).on;

    plugin.onload();
    await vi.waitFor(() => expect(saveData).toHaveBeenCalledTimes(1));
    expect(document.body.classList.contains(VALUE_DRAG_ENABLED_CLASS)).toBe(true);

    plugin.onunload();
    resolveSave();
    await new Promise((resolve) => window.setTimeout(resolve, 0));

    expect(workspaceOn).not.toHaveBeenCalled();
    expect(document.body.classList.contains(VALUE_DRAG_ENABLED_CLASS)).toBe(false);
    expect(plugin.hasPendingSettingsSave()).toBe(false);
    expect(MockNotice.messages).toEqual([]);
    expect(
      (plugin as unknown as { trackedDocuments: Set<Document> }).trackedDocuments.size,
    ).toBe(0);
  });

  it("releases cleanup callbacks in reverse order and isolates failures", () => {
    const { plugin } = createPlugin(createDefaultSettings());
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const order: string[] = [];
    document.body.classList.add(VALUE_DRAG_ENABLED_CLASS);
    const internals = plugin as unknown as {
      cleanupCallbacks: Array<() => void>;
      trackedDocuments: Set<Document>;
    };
    internals.trackedDocuments.add(document);
    internals.cleanupCallbacks.push(
      () => order.push("first"),
      () => {
        order.push("second");
        throw new Error("cleanup failed");
      },
      () => order.push("third"),
    );

    plugin.onunload();

    expect(order).toEqual(["third", "second", "first"]);
    expect(error).toHaveBeenCalledOnce();
    expect(document.body.classList.contains(VALUE_DRAG_ENABLED_CLASS)).toBe(false);
    expect(internals.trackedDocuments.size).toBe(0);
    error.mockRestore();
  });

  it("rolls back document owners when a later controller fails to initialize", async () => {
    const { plugin } = createPlugin(createDefaultSettings());
    const addSettingTab = vi.spyOn(plugin, "addSettingTab");
    const addEventListener = vi.spyOn(document, "addEventListener");
    const removeEventListener = vi.spyOn(document, "removeEventListener");
    const initializeKeySuggestions = vi
      .spyOn(KeySuggestionOrderController.prototype, "initialize")
      .mockImplementation(() => {
        throw new Error("suggestion initialization failed");
      });
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);

    plugin.onload();

    await vi.waitFor(() =>
      expect(error).toHaveBeenCalledWith(
        "Property Order: failed to initialize",
        expect.objectContaining({ message: "suggestion initialization failed" }),
      ),
    );
    expect(
      addEventListener.mock.calls.filter(([type]) => type === "pointerdown"),
    ).toHaveLength(1);
    expect(
      removeEventListener.mock.calls.filter(([type]) => type === "pointerdown"),
    ).toHaveLength(1);
    expect(addSettingTab).not.toHaveBeenCalled();
    expect(document.body.classList.contains(VALUE_DRAG_ENABLED_CLASS)).toBe(false);
    expect(
      (plugin as unknown as { cleanupCallbacks: Array<() => void> }).cleanupCallbacks,
    ).toEqual([]);

    initializeKeySuggestions.mockRestore();
    addEventListener.mockRestore();
    removeEventListener.mockRestore();
    error.mockRestore();
  });

  it("rejects a stale save requested after unload", async () => {
    const { plugin } = createPlugin(createDefaultSettings());
    await plugin.loadSettings();
    plugin.onunload();

    await expect(plugin.saveSettings()).rejects.toThrow(
      "Property Order settings cannot be saved after plugin unload.",
    );

    expect(document.body.classList.contains(VALUE_DRAG_ENABLED_CLASS)).toBe(false);
    expect(
      (plugin as unknown as { trackedDocuments: Set<Document> }).trackedDocuments.size,
    ).toBe(0);
  });

  it("does not downgrade future settings and preserves unknown fields on explicit save", async () => {
    const storedSettings = {
      ...createDefaultSettings(),
      schemaVersion: 999,
      keySuggestionSortMode: "future-sort",
      futureOption: { mode: "future" },
    };
    const { plugin, saveData } = createPlugin(storedSettings);

    await plugin.loadSettings();
    expect(saveData).not.toHaveBeenCalled();

    plugin.propertyOrderSettings.showDiagnostics = true;
    await plugin.saveSettings();

    expect(saveData).toHaveBeenCalledWith({
      ...storedSettings,
      showDiagnostics: true,
    });
  });

  it("serializes overlapping saves and writes the latest settings last", async () => {
    const { plugin, saveData } = createPlugin(createDefaultSettings());
    await plugin.loadSettings();
    const resolvers: Array<() => void> = [];
    saveData.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolvers.push(resolve);
        }),
    );

    plugin.propertyOrderSettings.language = "en";
    const firstSave = plugin.saveSettings();
    await vi.waitFor(() => expect(saveData).toHaveBeenCalledTimes(1));

    plugin.propertyOrderSettings.language = "zh-CN";
    const secondSave = plugin.saveSettings();
    expect(saveData).toHaveBeenCalledTimes(1);

    resolvers.shift()?.();
    await vi.waitFor(() => expect(saveData).toHaveBeenCalledTimes(2));
    expect(saveData.mock.calls[1]?.[0]).toMatchObject({ language: "zh-CN" });
    resolvers.shift()?.();

    await Promise.all([firstSave, secondSave]);
  });

  it("refreshes the live key menu even when persistence fails", async () => {
    const { plugin, saveData } = createPlugin(createDefaultSettings());
    await plugin.loadSettings();
    const refresh = vi.fn();
    (
      plugin as unknown as {
        keySuggestionOrderController: { refresh(): void };
      }
    ).keySuggestionOrderController = { refresh };
    saveData.mockRejectedValueOnce(new Error("disk unavailable"));

    await expect(plugin.saveSettings(true)).rejects.toThrow("disk unavailable");

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("merges external settings before saving and refreshes affected runtime state", async () => {
    const initialSettings = createDefaultSettings();
    const { plugin, saveData } = createPlugin(initialSettings);
    const loadData = vi.spyOn(plugin, "loadData");
    const externalSettings = {
      ...initialSettings,
      enablePropertyValueDrag: false,
      keySuggestionSortMode: "usage" as const,
    };
    loadData.mockResolvedValueOnce(initialSettings).mockResolvedValueOnce(externalSettings);

    await plugin.loadSettings();
    const refresh = vi.fn();
    (
      plugin as unknown as {
        keySuggestionOrderController: { refresh(): void };
      }
    ).keySuggestionOrderController = { refresh };
    plugin.propertyOrderSettings.language = "zh-CN";

    await plugin.saveSettings();

    expect(saveData).toHaveBeenLastCalledWith({
      ...externalSettings,
      language: "zh-CN",
    });
    expect(plugin.propertyOrderSettings).toMatchObject({
      enablePropertyValueDrag: false,
      keySuggestionSortMode: "usage",
      language: "zh-CN",
    });
    expect(document.body.classList.contains(VALUE_DRAG_ENABLED_CLASS)).toBe(false);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("keeps local and already-synced rules for different properties on save and reload", async () => {
    const initial = createDefaultSettings();
    const { plugin, loadData, saveData } = createPlugin(initial);
    await plugin.loadSettings();
    const external = { propertyKey: "priority", behavior: "frequency" as const };
    const local = { propertyKey: "status", behavior: "name" as const };
    plugin.propertyOrderSettings.valueSuggestionPropertyAssignments.push(local);
    loadData.mockResolvedValue({ ...initial, valueSuggestionPropertyAssignments: [external] });
    await plugin.saveSettings(false, true);
    const merged = { ...initial, valueSuggestionPropertyAssignments: [external, local] };
    expect(saveData).toHaveBeenLastCalledWith(merged);
    expect(plugin.propertyOrderSettings).toEqual(merged);

    loadData.mockResolvedValue(merged);
    await plugin.onExternalSettingsChange();
    expect(plugin.propertyOrderSettings).toEqual(merged);
  });

  it("retains pending edits on sync and refuses an incompatible future rule format on disk", async () => {
    const initial = createDefaultSettings();
    const { plugin, loadData, saveData } = createPlugin(initial);
    await plugin.loadSettings();
    const local = { propertyKey: "status", behavior: "name" as const };
    plugin.propertyOrderSettings.valueSuggestionPropertyAssignments.push(local);
    loadData.mockResolvedValue({ ...initial, schemaVersion: 999, valueSuggestionPropertyAssignments: { futureRules: [] } });
    await plugin.onExternalSettingsChange();
    expect(plugin.propertyOrderSettings.valueSuggestionPropertyAssignments).toEqual([local]);
    await expect(plugin.saveSettings()).rejects.toThrow("future settings format");
    expect(saveData).not.toHaveBeenCalled();
    expect(plugin.hasPendingSettingsSave()).toBe(true);

    loadData.mockResolvedValue(initial);
    await plugin.saveSettings();
    expect(saveData).toHaveBeenCalledExactlyOnceWith({ ...initial, valueSuggestionPropertyAssignments: [local] });
  });

  it("reloads external settings, preserves local edits, and refreshes live surfaces", async () => {
    const initialSettings = createDefaultSettings();
    const { loadData, plugin } = createPlugin(initialSettings);
    await plugin.loadSettings();
    const refreshSuggestions = vi.fn();
    const refreshSettings = vi.fn();
    (
      plugin as unknown as {
        keySuggestionOrderController: { refresh(): void };
        settingTab: { refreshAfterExternalSettingsChange(): void };
      }
    ).keySuggestionOrderController = { refresh: refreshSuggestions };
    (
      plugin as unknown as {
        settingTab: { refreshAfterExternalSettingsChange(): void };
      }
    ).settingTab = { refreshAfterExternalSettingsChange: refreshSettings };
    plugin.propertyOrderSettings.language = "zh-CN";
    loadData.mockResolvedValueOnce({
      ...initialSettings,
      enablePropertyValueDrag: false,
      keySuggestionSortMode: "usage",
    });

    await plugin.onExternalSettingsChange();

    expect(plugin.propertyOrderSettings).toMatchObject({
      enablePropertyValueDrag: false,
      keySuggestionSortMode: "usage",
      language: "zh-CN",
    });
    expect(document.body.classList.contains(VALUE_DRAG_ENABLED_CLASS)).toBe(false);
    expect(refreshSuggestions).toHaveBeenCalledOnce();
    expect(refreshSettings).toHaveBeenCalledOnce();
  });

  it("keeps a successful merged save when the settings panel has already gone away", async () => {
    const initial = createDefaultSettings();
    const { loadData, plugin, saveData } = createPlugin(initial);
    await plugin.loadSettings();
    const failure = new Error("Settings panel unavailable");
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    Reflect.set(plugin, "settingTab", {
      refreshAfterExternalSettingsChange: () => { throw failure; },
    });
    plugin.propertyOrderSettings.showDiagnostics = true;
    loadData.mockResolvedValueOnce({ ...initial, pinnedPropertyKeys: ["owner"] });

    await plugin.saveSettings();

    expect(saveData).toHaveBeenCalledOnce();
    expect(plugin.hasPendingSettingsSave()).toBe(false);
    expect(plugin.propertyOrderSettings.pinnedPropertyKeys).toEqual(["owner"]);
    expect(error).toHaveBeenCalledWith("Property Order: failed to refresh the settings panel", failure);
  });

  it("refreshes open key menus when external settings change only the language", async () => {
    const initialSettings = {
      ...createDefaultSettings(),
      groupKeySuggestionsByType: true,
      language: "en" as const,
    };
    const { loadData, plugin } = createPlugin(initialSettings);
    await plugin.loadSettings();
    const refresh = vi.fn();
    (
      plugin as unknown as {
        keySuggestionOrderController: { refresh(): void };
      }
    ).keySuggestionOrderController = { refresh };
    loadData.mockResolvedValueOnce({ ...initialSettings, language: "zh-CN" });

    await plugin.onExternalSettingsChange();

    expect(plugin.propertyOrderSettings.language).toBe("zh-CN");
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("refreshes key menu labels when a save merges an external language change", async () => {
    const initialSettings = {
      ...createDefaultSettings(),
      groupKeySuggestionsByType: true,
      language: "en" as const,
    };
    const { loadData, plugin } = createPlugin(initialSettings);
    await plugin.loadSettings();
    const refresh = vi.fn();
    (
      plugin as unknown as {
        keySuggestionOrderController: { refresh(): void };
      }
    ).keySuggestionOrderController = { refresh };
    plugin.propertyOrderSettings.showDiagnostics = true;
    loadData.mockResolvedValueOnce({ ...initialSettings, language: "zh-CN" });

    await plugin.saveSettings();

    expect(plugin.propertyOrderSettings).toMatchObject({
      language: "zh-CN",
      showDiagnostics: true,
    });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("serializes a new instance load behind an older instance's in-flight save", async () => {
    const initialSettings = createDefaultSettings();
    const { plugin: oldPlugin, saveData: oldSaveData } = createPlugin(initialSettings);
    await oldPlugin.loadSettings();
    let resolveOldSave!: () => void;
    oldSaveData.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveOldSave = resolve;
        }),
    );
    oldPlugin.propertyOrderSettings.language = "en";
    const oldSave = oldPlugin.saveSettings();
    await vi.waitFor(() => expect(oldSaveData).toHaveBeenCalledOnce());
    oldPlugin.onunload();

    const { loadData: newLoadData, plugin: newPlugin } = createPlugin({
      ...initialSettings,
      language: "en",
    });
    Object.assign(newPlugin, { app: oldPlugin.app });
    const newLoad = newPlugin.loadSettings();
    await Promise.resolve();
    expect(newLoadData).not.toHaveBeenCalled();

    resolveOldSave();
    await expect(oldSave).resolves.toBeUndefined();
    await expect(newLoad).resolves.toBe(true);
    expect(newLoadData).toHaveBeenCalledOnce();
    expect(newPlugin.propertyOrderSettings.language).toBe("en");
  });

  it("continues with a queued save after the in-flight batch fails", async () => {
    const { plugin, saveData } = createPlugin(createDefaultSettings());
    await plugin.loadSettings();
    const saves: Array<{
      reject(reason: unknown): void;
      resolve(): void;
    }> = [];
    saveData.mockImplementation(
      () =>
        new Promise<void>((resolve, reject) => {
          saves.push({ reject, resolve });
        }),
    );

    plugin.propertyOrderSettings.language = "en";
    const firstSave = plugin.saveSettings();
    const firstResult = expect(firstSave).rejects.toThrow("disk unavailable");
    await vi.waitFor(() => expect(saveData).toHaveBeenCalledTimes(1));

    plugin.propertyOrderSettings.language = "zh-CN";
    const secondSave = plugin.saveSettings();
    saves[0]?.reject(new Error("disk unavailable"));

    await firstResult;
    await vi.waitFor(() => expect(saveData).toHaveBeenCalledTimes(2));
    expect(saveData.mock.calls[1]?.[0]).toMatchObject({ language: "zh-CN" });
    saves[1]?.resolve();
    await expect(secondSave).resolves.toBeUndefined();
  });

  it("starts a new batch when a resolved caller immediately requests another save", async () => {
    const { plugin, saveData } = createPlugin(createDefaultSettings());
    await plugin.loadSettings();

    plugin.propertyOrderSettings.language = "en";
    await plugin.saveSettings();
    plugin.propertyOrderSettings.language = "zh-TW";
    await plugin.saveSettings();

    expect(saveData).toHaveBeenCalledTimes(2);
    expect(saveData.mock.calls[1]?.[0]).toMatchObject({ language: "zh-TW" });
  });

  it("scopes touch capture to the enabled setting and removes it on unload", async () => {
    const { plugin } = createPlugin(createDefaultSettings());
    await plugin.loadSettings();
    expect(document.body.classList.contains(VALUE_DRAG_ENABLED_CLASS)).toBe(true);

    plugin.propertyOrderSettings.enablePropertyValueDrag = false;
    await plugin.saveSettings();
    expect(document.body.classList.contains(VALUE_DRAG_ENABLED_CLASS)).toBe(false);

    plugin.propertyOrderSettings.enablePropertyValueDrag = true;
    await plugin.saveSettings();
    plugin.onunload();
    expect(document.body.classList.contains(VALUE_DRAG_ENABLED_CLASS)).toBe(false);
  });

  it("marks property values as available for menu-armed drag in the mobile app", async () => {
    Platform.isMobileApp = true;
    const { plugin } = createPlugin(createDefaultSettings());

    await plugin.loadSettings();

    expect(document.body.classList.contains(VALUE_DRAG_ENABLED_CLASS)).toBe(true);
  });
});


describe("keyboard value order command", () => {
  it("updates the registered command name for local and synced language changes", async () => {
    const initial = { ...createDefaultSettings(), language: "en" as const };
    const { plugin, loadData } = createPlugin(initial);
    const add = vi.spyOn(plugin, "addCommand");
    const remove = vi.spyOn(plugin, "removeCommand");
    plugin.onload();
    await vi.waitFor(() => expect(add).toHaveBeenCalledOnce());
    const first = add.mock.calls[0][0];
    expect(first.name).toBe("Reorder property values");
    plugin.propertyOrderSettings.language = "zh-CN";
    await plugin.saveSettings();
    expect(remove).toHaveBeenCalledExactlyOnceWith(first.id);
    expect(add.mock.lastCall?.[0]).toEqual({ ...first, name: "重排属性值" });

    loadData.mockResolvedValue(initial);
    await plugin.onExternalSettingsChange();
    expect(add.mock.lastCall?.[0]).toEqual(first);
    await plugin.onExternalSettingsChange();
    expect(add).toHaveBeenCalledTimes(3);
    plugin.onunload();
    expect(remove).toHaveBeenLastCalledWith(first.id);
  });

  it("registers a Markdown-only command without a default hotkey and releases its dialog on unload", async () => {
    const { plugin } = createPlugin(createDefaultSettings());
    const addCommand = vi.spyOn(plugin, "addCommand");
    let view: MarkdownView | null = null;
    Object.assign(plugin.app.workspace, { getActiveViewOfType: () => view });
    const draft = {
      properties: [{ key: "tags", values: ["alpha", "beta"], canSource: true }],
      submit: vi.fn().mockResolvedValue(true),
      cancel: vi.fn(),
    };
    const prepare = vi.spyOn(PropertyValueOrderController.prototype, "prepareKeyboardReorder").mockReturnValue(draft);
    plugin.onload();
    await vi.waitFor(() => expect(addCommand).toHaveBeenCalledOnce());
    const command = addCommand.mock.calls[0]?.[0] as Command;
    expect(command.id).toBe("reorder-property-values");
    expect(command.hotkeys).toBeUndefined();
    expect(command.checkCallback?.(true)).toBe(false);
    view = Object.assign(new MarkdownView({} as never), { file: { path: "Note.md" }, containerEl: document.createElement("div") });
    expect(command.checkCallback?.(true)).toBe(true);
    expect(prepare).not.toHaveBeenCalled();
    expect(command.checkCallback?.(false)).toBe(true);
    expect(document.querySelector(".property-order-keyboard-reorder")).not.toBeNull();
    command.checkCallback?.(false);
    expect(draft.cancel).toHaveBeenCalledOnce();
    plugin.onunload();
    expect(draft.cancel).toHaveBeenCalledTimes(2);
    expect(document.querySelector(".property-order-keyboard-reorder")).toBeNull();
    expect(command.checkCallback?.(false)).toBe(false);
    prepare.mockRestore();
  });
});
