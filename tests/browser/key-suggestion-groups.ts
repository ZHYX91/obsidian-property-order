import type { Plugin } from "obsidian";

import "../setup/obsidian-dom";
import { KeySuggestionOrderController } from "../../src/features/key-order/key-suggestion-controller";
import { createDefaultSettings } from "../../src/shared/settings";

const menu = document.querySelector(".suggestion");
const editor = document.querySelector(".metadata-property-key input");
const committed = document.querySelector("#committed");
if (!(menu instanceof HTMLElement) || !(editor instanceof HTMLInputElement) ||
  !(committed instanceof HTMLOutputElement)) throw new Error("Property-key fixture is incomplete");

// Model the host's delegated click and hover on the original native options.
// The controller under test owns the reorder, group labels and keyboard bridge.
menu.addEventListener("mousedown", (event) => event.preventDefault());
menu.addEventListener("mousemove", (event) => {
  const candidate = (event.target as Element).closest(".suggestion-item");
  if (candidate == null) return;
  for (const item of menu.querySelectorAll(".suggestion-item")) {
    item.classList.toggle("is-selected", item === candidate);
  }
});
menu.addEventListener("click", (event) => {
  const candidate = (event.target as Element).closest(".suggestion-item");
  if (candidate == null) return;
  editor.value = candidate.textContent.trim();
  committed.value = editor.value;
  committed.dataset.count = String(Number(committed.dataset.count) + 1);
});

const plugin = {
  app: {
    workspace: { containerEl: document.body, iterateAllLeaves() {}, on: () => ({}), offref() {} },
    metadataCache: { on: () => ({}), offref() {} },
    vault: {
      configDir: ".obsidian",
      adapter: {
        exists: async () => true,
        read: async () => JSON.stringify({ types: { priority: "text", status: "text", rating: "number" } }),
      },
    },
  },
  registerEvent() {},
} as unknown as Plugin;
const settings = { ...createDefaultSettings(), groupKeySuggestionsByType: true };
const cleanup = new KeySuggestionOrderController(plugin, () => settings).initialize();
window.addEventListener("pagehide", cleanup, { once: true });
