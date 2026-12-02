// @vitest-environment happy-dom

import { Window as HappyDomWindow } from "happy-dom";
import {
  MarkdownView,
  parseYaml,
  Platform,
  type Editor,
  type EditorTransaction,
  type Plugin,
  type TFile,
  type WorkspaceLeaf,
} from "obsidian";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { installRafHarness } from "../../helpers/animation-frame";
const noticeSpy = vi.hoisted(() => vi.fn());
const noticeElements = vi.hoisted(() => [] as HTMLElement[]);
const menuHarness = vi.hoisted(() => ({
  forEvent: vi.fn(),
  items: [] as Array<{
    click(): void;
    icon: string | null;
    title: string;
  }>,
}));

vi.mock("obsidian", () => ({
  getLanguage: () => "en",
  moment: { locale: () => "en" },
  MarkdownView: class MarkdownView {},
  Platform: { isMobileApp: false },
  parseYaml: vi.fn(),
  Notice: class Notice {
    messageEl = document.createElement("div");

    constructor(message: string | DocumentFragment) {
      this.setMessage(message);
      noticeSpy(this.messageEl.textContent ?? "");
      noticeElements.push(this.messageEl);
    }

    setMessage(message: string | DocumentFragment) {
      this.messageEl.replaceChildren();

      if (typeof message === "string") {
        this.messageEl.textContent = message;
      } else {
        this.messageEl.append(message);
      }

      return this;
    }

    hide() {
      this.messageEl.remove();
    }
  },
  Menu: class Menu {
    static forEvent(event: MouseEvent) {
      menuHarness.forEvent(event);
      return {
        addItem(
          callback: (item: {
            onClick(handler: () => void): unknown;
            setIcon(icon: string): unknown;
            setTitle(title: string): unknown;
          }) => void,
        ) {
          const record = {
            click: (() => undefined) as () => void,
            icon: null as string | null,
            title: "",
          };
          const item = {
            onClick(handler: () => void) {
              record.click = handler;
              return item;
            },
            setIcon(icon: string) {
              record.icon = icon;
              return item;
            },
            setTitle(title: string) {
              record.title = title;
              return item;
            },
          };
          callback(item);
          menuHarness.items.push(record);
          return this;
        },
      };
    }
  },
}));

import {
  MOBILE_REORDER_ARM_TIMEOUT_MS,
  PropertyValueOrderController,
} from "../../../src/features/value-order/value-drag-controller";
import * as frontmatterBounds from "../../../src/core/frontmatter/bounds";
import { getFrontmatterTextListPropertyValues } from "../../../src/core/frontmatter";
import { TOUCH_LONG_PRESS_MS } from "../../../src/core/interaction/pointer-drag";
import { createDefaultSettings } from "../../../src/shared/settings";
import type { PropertyOrderSettings } from "../../../src/shared/types";
import { FLOW_ROOT_DOCUMENTS } from "../../fixtures/frontmatter-roots";
import { parseFrontmatterDocument } from "../../helpers/frontmatter-oracle";

interface ControllerHarness {
  cleanup(): void;
  container: HTMLElement;
  controller: PropertyValueOrderController;
  editor: {
    editorSurface: HTMLElement;
    focus: ReturnType<typeof vi.fn>;
    getContent(): string;
    instance: Editor;
    setContent(content: string): void;
    transaction: ReturnType<typeof vi.fn>;
  };
  editorChange(editor?: Editor): void;
  file: TFile;
  frontmatter: Record<string, unknown>;
  layoutChange(): void;
  leaf: {
    containerEl: HTMLElement;
    view: MarkdownView;
  };
  closeWorkspaceWindow(targetWindow: Window): void;
  openWorkspaceWindow(targetWindow: Window): void;
  pill: HTMLElement;
  plugin: Plugin;
  settings: PropertyOrderSettings;
}

function createRect(left: number, right: number): DOMRect {
  return {
    bottom: 40,
    height: 40,
    left,
    right,
    top: 0,
    width: right - left,
    x: left,
    y: 0,
    toJSON: () => ({}),
  };
}

function createEditorHarness(
  initialContent: string,
  parentElement: HTMLElement = document.body,
): ControllerHarness["editor"] {
  let content = initialContent;
  const editorSurface = document.createElement("div");
  editorSurface.className = "cm-content";
  editorSurface.contentEditable = "true";
  editorSurface.tabIndex = -1;
  parentElement.appendChild(editorSurface);
  const focus = vi.fn(() => editorSurface.focus());
  const transaction = vi.fn((editorTransaction: EditorTransaction) => {
    const changes = editorTransaction.changes;

    if (changes == null) {
      return;
    }

    const resolvedChanges = changes.map((change) => ({
      fromOffset: positionToOffset(content, change.from),
      text: change.text,
      toOffset: positionToOffset(content, change.to ?? change.from),
    }));
    content = resolvedChanges
      .slice()
      .sort((left, right) => right.fromOffset - left.fromOffset)
      .reduce(
        (result, change) =>
          `${result.slice(0, change.fromOffset)}${change.text}${result.slice(change.toOffset)}`,
        content,
      );
  });
  const instance = {
    blur: () => editorSurface.blur(),
    focus,
    getValue: () => content,
    hasFocus: () => document.activeElement === editorSurface,
    offsetToPos: (offset: number) => {
      const lines = content.slice(0, offset).split("\n");
      return { line: lines.length - 1, ch: lines.at(-1)?.length ?? 0 };
    },
    transaction,
  } as unknown as Editor;

  return {
    editorSurface,
    focus,
    getContent: () => content,
    instance,
    setContent: (nextContent) => {
      content = nextContent;
    },
    transaction,
  };
}

function rerenderHostListProperties(pane: HTMLElement, content: string): void {
  for (const property of pane.querySelectorAll<HTMLElement>(".metadata-property")) {
    const propertyKey = property.dataset.propertyKey;
    const currentContainer = property.querySelector<HTMLElement>(".multi-select-container");
    const mismatchValue = property.querySelector<HTMLElement>(".metadata-property-value");
    const hasListMismatchEvidence =
      property.querySelector<HTMLElement>(".metadata-property-icon")?.dataset.icon === "list" &&
      property.querySelector(".metadata-property-warning-icon") != null;
    const currentValueHost = currentContainer ?? (hasListMismatchEvidence ? mismatchValue : null);

    if (propertyKey == null || currentValueHost == null) {
      continue;
    }

    const values = getFrontmatterTextListPropertyValues(content, propertyKey);

    if (values == null) {
      continue;
    }

    const rect = currentValueHost.getBoundingClientRect();
    const nextContainer = document.createElement("div");
    nextContainer.className = "multi-select-container";
    nextContainer.getBoundingClientRect = () => rect;

    if (values.length === 0) {
      const placeholder = document.createElement("div");
      placeholder.className = "metadata-property-value-placeholder";
      placeholder.textContent = "No value";
      nextContainer.appendChild(placeholder);
    } else {
      for (const [index, value] of values.entries()) {
        const pill = document.createElement("div");
        pill.className = "multi-select-pill";
        pill.textContent = value;
        pill.getBoundingClientRect = () =>
          createRect(rect.left + index * 110, rect.left + index * 110 + 100);
        nextContainer.appendChild(pill);
      }
    }

    currentValueHost.replaceWith(nextContainer);
  }
}

function positionToOffset(
  content: string,
  position: { ch: number; line: number },
): number {
  const lines = content.split("\n");
  let offset = 0;

  for (let line = 0; line < position.line; line += 1) {
    offset += (lines[line]?.length ?? 0) + 1;
  }

  return offset + position.ch;
}

function renderWikilinkPill(pill: HTMLElement, target: string, displayText: string): void {
  pill.textContent = "";
  const content = document.createElement("div");
  content.className = "multi-select-pill-content internal-link";
  content.setAttribute("data-href", target);
  content.textContent = displayText;
  pill.appendChild(content);
}

function createHarness(): ControllerHarness {
  const settings = createDefaultSettings();
  const file = { path: "Source.md" } as TFile;
  const frontmatter: Record<string, unknown> = { flow: ["alpha", "beta"] };
  const pane = document.createElement("div");
  pane.className = "workspace-leaf";
  const metadata = document.createElement("div");
  metadata.className = "metadata-container";
  const property = document.createElement("div");
  property.className = "metadata-property";
  property.dataset.propertyKey = "flow";
  const container = document.createElement("div");
  container.className = "multi-select-container";
  container.getBoundingClientRect = () => createRect(0, 300);
  const pill = document.createElement("div");
  pill.className = "multi-select-pill";
  pill.textContent = "alpha";
  pill.getBoundingClientRect = () => createRect(0, 100);
  const secondPill = document.createElement("div");
  secondPill.className = "multi-select-pill";
  secondPill.textContent = "beta";
  secondPill.getBoundingClientRect = () => createRect(120, 220);
  container.append(pill, secondPill);
  property.appendChild(container);
  metadata.appendChild(property);
  pane.appendChild(metadata);
  document.body.appendChild(pane);

  const editor = createEditorHarness("---\nflow: [alpha, beta]\n---\n", pane);
  const view = Object.assign(new MarkdownView({} as never), {
    containerEl: pane,
    contentEl: pane,
    editor: editor.instance,
    file,
    getMode: () => "source",
    getViewData: () => editor.getContent(),
    requestSave: vi.fn(),
    setViewData: vi.fn((nextContent: string) => {
      editor.setContent(nextContent);
      rerenderHostListProperties(pane, nextContent);
    }),
  }) as MarkdownView;
  const leaf = {
    containerEl: pane,
    view,
  };
  let windowOpenCallback: ((_workspaceWindow: unknown, targetWindow: Window) => void) | null = null;
  let windowCloseCallback: ((_workspaceWindow: unknown, targetWindow: Window) => void) | null = null;
  let layoutChangeCallback: (() => void) | null = null;
  let editorChangeCallback: ((editor: Editor) => void) | null = null;
  const plugin = {
    app: {
      vault: { getAbstractFileByPath: (path: string) => path === file.path ? file : null },
      metadataCache: {
        getFileCache: () => ({ frontmatter }),
      },
      workspace: {
        containerEl: document.createElement("div"),
        getActiveFile: () => leaf.view.file,
        getMostRecentLeaf: () => leaf,
        iterateAllLeaves: (callback: (value: typeof leaf) => void) => callback(leaf),
        offref: vi.fn(),
        on: vi.fn(
          (
            name: string,
            callback: (...args: unknown[]) => void,
          ) => {
            if (name === "window-open") {
              windowOpenCallback = callback as (
                _workspaceWindow: unknown,
                targetWindow: Window,
              ) => void;
            } else if (name === "window-close") {
              windowCloseCallback = callback as (
                _workspaceWindow: unknown,
                targetWindow: Window,
              ) => void;
            } else if (name === "layout-change") {
              layoutChangeCallback = callback;
            } else if (name === "editor-change") {
              editorChangeCallback = callback as (editor: Editor) => void;
            }

            return { type: name };
          },
        ),
        trigger: vi.fn(),
      },
    },
    registerEvent: vi.fn(),
  } as unknown as Plugin;
  const controller = new PropertyValueOrderController(plugin, () => settings);
  const disposeController = controller.initialize();

  return {
    cleanup() {
      disposeController();
    },
    closeWorkspaceWindow(targetWindow: Window) {
      windowCloseCallback?.({} as never, targetWindow);
    },
    container,
    controller,
    editor,
    editorChange(targetEditor = editor.instance) {
      editorChangeCallback?.(targetEditor);
    },
    file,
    frontmatter,
    layoutChange() {
      layoutChangeCallback?.();
    },
    leaf,
    openWorkspaceWindow(targetWindow: Window) {
      windowOpenCallback?.({} as never, targetWindow);
    },
    pill,
    plugin,
    settings,
  };
}

function addScalarProperty(
  harness: ControllerHarness,
  propertyKey: string,
  left = 320,
  right = 600,
): HTMLElement {
  const property = document.createElement("div");
  property.className = "metadata-property";
  property.dataset.propertyKey = propertyKey;
  property.getBoundingClientRect = () => createRect(left, right);
  const icon = document.createElement("div");
  icon.className = "metadata-property-icon";
  icon.dataset.icon = "text";
  const value = document.createElement("div");
  value.className = "metadata-property-value";
  const input = document.createElement("input");
  value.appendChild(input);
  property.append(icon, value);
  harness.container.closest(".metadata-container")?.appendChild(property);
  return property;
}

function addEmptyListProperty(
  harness: ControllerHarness,
  propertyKey: string,
  left = 320,
  right = 600,
): { container: HTMLElement; placeholder: HTMLElement; property: HTMLElement } {
  const property = document.createElement("div");
  property.className = "metadata-property";
  property.dataset.propertyKey = propertyKey;
  property.getBoundingClientRect = () => createRect(left, right);
  const container = document.createElement("div");
  container.className = "multi-select-container";
  container.getBoundingClientRect = () => createRect(left, right);
  const placeholder = document.createElement("div");
  placeholder.className = "metadata-property-value-placeholder";
  placeholder.textContent = "No value";
  container.appendChild(placeholder);
  property.appendChild(container);
  harness.container.closest(".metadata-container")?.appendChild(property);
  return { container, placeholder, property };
}

function addScalarBackedListProperty(
  harness: ControllerHarness,
  propertyKey: string,
  value: string,
  left = 320,
  right = 600,
): { container: HTMLElement; pill: HTMLElement; property: HTMLElement } {
  const property = document.createElement("div");
  property.className = "metadata-property";
  property.dataset.propertyKey = propertyKey;
  property.getBoundingClientRect = () => createRect(left, right);
  const container = document.createElement("div");
  container.className = "multi-select-container";
  container.getBoundingClientRect = () => createRect(left, right);
  const pill = document.createElement("div");
  pill.className = "multi-select-pill";
  pill.textContent = value;
  pill.getBoundingClientRect = () => createRect(left + 10, left + 110);
  container.appendChild(pill);
  property.appendChild(container);
  harness.container.closest(".metadata-container")?.appendChild(property);
  return { container, pill, property };
}

function addListTypeMismatchProperty(
  harness: ControllerHarness,
  propertyKey: string,
  displayValue = "",
  left = 320,
  right = 600,
): { input: HTMLInputElement; property: HTMLElement; value: HTMLElement } {
  const property = document.createElement("div");
  property.className = "metadata-property";
  property.dataset.propertyKey = propertyKey;
  property.getBoundingClientRect = () => createRect(left, right);
  const icon = document.createElement("div");
  icon.className = "metadata-property-icon";
  icon.dataset.icon = "list";
  const value = document.createElement("div");
  value.className = "metadata-property-value";
  value.getBoundingClientRect = () => createRect(left, right);
  const input = document.createElement("input");
  input.className = "metadata-input-number";
  input.value = displayValue;
  const warning = document.createElement("div");
  warning.className = "metadata-property-warning-icon";
  value.append(input, warning);
  property.append(icon, value);
  harness.container.closest(".metadata-container")?.appendChild(property);
  return { input, property, value };
}

function addUnknownListTypeMismatchProperty(
  harness: ControllerHarness,
  propertyKey: string,
  displayValue: string,
  left = 320,
  right = 600,
): { property: HTMLElement; unknownValue: HTMLElement; value: HTMLElement } {
  const property = document.createElement("div");
  property.className = "metadata-property";
  property.dataset.propertyKey = propertyKey;
  property.getBoundingClientRect = () => createRect(left, right);
  const icon = document.createElement("div");
  icon.className = "metadata-property-icon";
  icon.dataset.icon = "list";
  const value = document.createElement("div");
  value.className = "metadata-property-value";
  value.getBoundingClientRect = () => createRect(left, right);
  const unknownValue = document.createElement("span");
  unknownValue.className = "metadata-property-value-item mod-unknown";
  unknownValue.textContent = displayValue;
  const warning = document.createElement("div");
  warning.className = "metadata-property-warning-icon";
  value.append(unknownValue, warning);
  property.append(icon, value);
  harness.container.closest(".metadata-container")?.appendChild(property);
  return { property, unknownValue, value };
}

function renderEmptyListTypeMismatchProperty(
  property: HTMLElement,
  left = 0,
  right = 300,
): { input: HTMLInputElement; value: HTMLElement } {
  let icon = property.querySelector<HTMLElement>(".metadata-property-icon");

  if (icon == null) {
    icon = document.createElement("div");
    icon.className = "metadata-property-icon";
    property.prepend(icon);
  }

  icon.dataset.icon = "list";
  const value = document.createElement("div");
  value.className = "metadata-property-value";
  value.getBoundingClientRect = () => createRect(left, right);
  const input = document.createElement("input");
  input.className = "metadata-input-text";
  input.value = "";
  const warning = document.createElement("div");
  warning.className = "metadata-property-warning-icon";
  value.append(input, warning);
  property.querySelector(".multi-select-container")?.replaceWith(value);
  return { input, value };
}

function dispatchPointer(
  target: EventTarget,
  type: "pointerdown" | "pointermove" | "pointerup" | "pointercancel",
  clientX: number,
  pointerType: "mouse" | "touch" | "pen" = "mouse",
): void {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      button: 0,
      clientX,
      clientY: 20,
      pointerId: 1,
      pointerType,
    }),
  );
}

function dispatchTouchMove(target: EventTarget): Event {
  const event = new Event("touchmove", { bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

async function waitForDragFinish(): Promise<void> {
  await vi.waitFor(() =>
    expect(document.querySelector(".property-order-drag-preview")).toBeNull(),
  );
  await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
}

describe("PropertyValueOrderController", () => {
  it.each(["desktop press", "mobile menu", "mobile arm"])(
    "audit regression: cancels when the selected row changes after %s",
    async (phase) => {
      installRafHarness();
      const harness = createHarness();
      try {
        const original = "---\nflow: [alpha, beta]\nother: [alpha, beta]\n---\n";
        harness.editor.setContent(original);
        harness.frontmatter.other = ["alpha", "beta"];
        const pointerType = phase === "desktop press" ? "mouse" : "touch";
        Platform.isMobileApp = pointerType === "touch";

        if (pointerType === "mouse") {
          dispatchPointer(harness.pill, "pointerdown", 10, pointerType);
        } else {
          harness.pill.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
          expect(menuHarness.items).toHaveLength(1);
          if (phase === "mobile arm") menuHarness.items[0]?.click();
        }

        // The native host reuses both the row and its pill for a different YAML key.
        const sourceRow = harness.container.closest<HTMLElement>(".metadata-property");
        expect(sourceRow).not.toBeNull();
        sourceRow?.setAttribute("data-property-key", "other");

        if (pointerType === "touch") {
          if (phase === "mobile menu") menuHarness.items[0]?.click();
          dispatchPointer(harness.pill, "pointerdown", 10, pointerType);
        }
        dispatchPointer(document, "pointermove", 250, pointerType);
        dispatchPointer(document, "pointerup", 250, pointerType);
        await waitForDragFinish();

        expect(harness.editor.getContent()).toBe(original);
        expect(harness.editor.transaction).not.toHaveBeenCalled();
        expect(harness.leaf.view.requestSave).not.toHaveBeenCalled();
      } finally {
        harness.cleanup();
      }
    },
  );

  it.each(["missing", "unsupported"])(
    "audit regression: rejects a formerly %s destination that became a list during the drag",
    async (initial) => {
      installRafHarness();
      const harness = createHarness();
      try {
        const source = "---\nflow: [alpha, beta]\n";
        const initialTarget = initial === "missing" ? "" : "target: {priority: high}\n";
        harness.editor.setContent(source + initialTarget + "---\n");
        if (initial === "unsupported") harness.frontmatter.target = { priority: "high" };
        dispatchPointer(harness.pill, "pointerdown", 10);
        dispatchPointer(document, "pointermove", 250);
        expect(document.querySelector(".property-order-drag-preview")).not.toBeNull();

        // A separate edit updates the buffer and the visible Properties row together.
        const externalEdit = source + "target: [new]\n---\n";
        harness.editor.setContent(externalEdit);
        harness.frontmatter.target = ["new"];
        addScalarBackedListProperty(harness, "target", "new");

        dispatchPointer(document, "pointermove", 550);
        dispatchPointer(document, "pointerup", 550);
        await waitForDragFinish();

        expect(harness.editor.getContent()).toBe(externalEdit);
        expect(harness.editor.transaction).not.toHaveBeenCalled();
        expect(harness.leaf.view.requestSave).not.toHaveBeenCalled();
      } finally {
        harness.cleanup();
      }
    },
  );

  it("audit regression: cancels a pointer drag disabled after the last move and before release", async () => {
    installRafHarness();
    const harness = createHarness();
    try {
      const original = harness.editor.getContent();
      dispatchPointer(harness.pill, "pointerdown", 10);
      dispatchPointer(document, "pointermove", 250);
      harness.settings.enablePropertyValueDrag = false;
      dispatchPointer(document, "pointerup", 250);
      await waitForDragFinish();

      expect(harness.editor.getContent()).toBe(original);
      expect(harness.editor.transaction).not.toHaveBeenCalled();
      expect(harness.leaf.view.requestSave).not.toHaveBeenCalled();
    } finally {
      harness.cleanup();
    }
  });

  it.each(["before threshold", "after threshold"])(
    "cancels when the selected value's YAML spelling changes %s despite identical native text",
    async (phase) => {
      const raf = installRafHarness();
      const harness = createHarness();
      harness.frontmatter.source = 255;
      const original = "---\nflow: [alpha, beta]\nsource: 0xFF\n---\n";
      const updated = original.replace("0xFF", "255");
      harness.editor.setContent(original);
      const source = addListTypeMismatchProperty(harness, "source", "255");

      dispatchPointer(source.input, "pointerdown", 400);
      if (phase === "before threshold") harness.editor.setContent(updated);
      dispatchPointer(document, "pointermove", 10);
      raf.flush();
      if (phase === "after threshold") harness.editor.setContent(updated);
      dispatchPointer(document, "pointerup", 10);

      await waitForDragFinish();
      expect(harness.editor.getContent()).toBe(updated);
      expect(harness.editor.transaction).not.toHaveBeenCalled();
      expect(harness.leaf.view.requestSave).not.toHaveBeenCalled();
      harness.cleanup();
    },
  );

  it("keeps a body edit made between the initial press and the drag threshold", async () => {
    installRafHarness();
    const harness = createHarness();
    dispatchPointer(harness.pill, "pointerdown", 10);
    harness.editor.setContent(harness.editor.getContent() + "New body\n");
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);

    await waitForDragFinish();
    expect(harness.editor.getContent()).toBe("---\nflow: [beta, alpha]\n---\nNew body\n");
    expect(harness.editor.transaction).toHaveBeenCalledTimes(1);
    expect(harness.leaf.view.requestSave).toHaveBeenCalledTimes(1);
    harness.cleanup();
  });

  it("rejects a mobile menu opened before the view switched files", () => {
    const harness = createHarness();
    Platform.isMobileApp = true;
    harness.pill.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true }));
    expect(menuHarness.items).toHaveLength(1);
    harness.leaf.view.file = { path: harness.file.path } as TFile;
    menuHarness.items[0]?.click();
    expect(harness.pill.classList.contains("property-order-mobile-reorder-armed")).toBe(false);
    expect(harness.editor.transaction).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("checks cross-property dragging again after the target editor blurs", async () => {
    installRafHarness();
    const harness = createHarness();
    const original = "---\nflow: [alpha, beta]\ntarget: [gamma]\n---\n";
    harness.editor.setContent(original);
    const target = addScalarBackedListProperty(harness, "target", "gamma");
    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 550);
    const input = document.createElement("input");
    target.property.appendChild(input);
    input.focus();
    input.addEventListener("blur", () => { harness.settings.enableCrossPropertyDrag = false; }, { once: true });
    dispatchPointer(document, "pointerup", 550);

    await waitForDragFinish();
    expect(harness.settings.enableCrossPropertyDrag).toBe(false);
    expect(harness.editor.getContent()).toBe(original);
    expect(harness.editor.transaction).not.toHaveBeenCalled();
    expect(harness.leaf.view.requestSave).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it.each(FLOW_ROOT_DOCUMENTS)("does not start a drag against $name", async ({ source }) => {
    const harness = createHarness();
    try {
      harness.editor.setContent(source);
      Object.assign(harness.frontmatter, parseFrontmatterDocument(source).data);
      dispatchPointer(harness.pill, "pointerdown", 10);
      dispatchPointer(document, "pointermove", 250);
      dispatchPointer(document, "pointerup", 250);
      await waitForDragFinish();

      expect(harness.editor.getContent()).toBe(source);
      expect(harness.editor.transaction).not.toHaveBeenCalled();
      expect(harness.leaf.view.requestSave).not.toHaveBeenCalled();
    } finally {
      harness.cleanup();
    }
  });

  beforeEach(() => {
    document.body.replaceChildren();
    noticeSpy.mockReset();
    noticeElements.length = 0;
    vi.mocked(parseYaml).mockReset();
    menuHarness.forEvent.mockReset();
    menuHarness.items.length = 0;
    Platform.isMobileApp = false;
    // Happy DOM has no layout. Model the topmost native row or editor at the given point.
    vi.spyOn(document, "elementFromPoint").mockImplementation((x, y) =>
      [...document.querySelectorAll<HTMLElement>(".metadata-property, .metadata-property-value, .multi-select-container")]
        .reverse().find((element) => {
          const rect = element.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0 &&
            x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
        }) ?? null,
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("rolls back listeners when a document attachment fails partway through", () => {
    const originalAddEventListener = document.addEventListener;
    const addEventListener = vi
      .spyOn(document, "addEventListener")
      .mockImplementation(function (
        this: Document,
        type: string,
        listener: EventListenerOrEventListenerObject,
        options?: boolean | AddEventListenerOptions,
      ): void {
        if (type === "pointermove") {
          throw new Error("listener rejected");
        }

        originalAddEventListener.call(this, type, listener, options);
      } as typeof document.addEventListener);
    const removeEventListener = vi.spyOn(document, "removeEventListener");
    const plugin = {
      app: {
        workspace: {
          containerEl: document.createElement("div"),
          iterateAllLeaves: vi.fn(),
          offref: vi.fn(),
          on: vi.fn(() => ({})),
        },
      },
      registerEvent: vi.fn(),
    } as unknown as Plugin;
    const controller = new PropertyValueOrderController(
      plugin,
      () => createDefaultSettings(),
    );

    expect(() => controller.initialize()).toThrow("listener rejected");
    expect(addEventListener).toHaveBeenCalledWith(
      "pointerdown",
      expect.any(Function),
      true,
    );
    expect(removeEventListener).toHaveBeenCalledWith(
      "pointerdown",
      expect.any(Function),
      true,
    );
    expect(
      (
        controller as unknown as {
          registeredDocumentCleanups: Map<Document, () => void>;
        }
      ).registeredDocumentCleanups.size,
    ).toBe(0);
    expect(() => {
      controller.dispose();
      controller.dispose();
    }).not.toThrow();
  });

  it("releases registered host events immediately when initialization later fails", () => {
    const firstRef = { type: "window-open" };
    const secondRef = { type: "window-close" };
    const offref = vi.fn();
    const registerEvent = vi
      .fn()
      .mockImplementationOnce(() => undefined)
      .mockImplementationOnce(() => {
        throw new Error("plugin registration failed");
      });
    const plugin = {
      app: {
        workspace: {
          containerEl: document.createElement("div"),
          iterateAllLeaves: vi.fn(),
          offref,
          on: vi.fn().mockReturnValueOnce(firstRef).mockReturnValueOnce(secondRef),
        },
      },
      registerEvent,
    } as unknown as Plugin;
    const controller = new PropertyValueOrderController(
      plugin,
      () => createDefaultSettings(),
    );

    expect(() => controller.initialize()).toThrow("plugin registration failed");
    expect(offref).toHaveBeenNthCalledWith(1, secondRef);
    expect(offref).toHaveBeenNthCalledWith(2, firstRef);
    expect(() => controller.dispose()).not.toThrow();
  });

  it("releases document owners even when interaction cleanup itself throws", () => {
    const removeEventListener = vi.spyOn(document, "removeEventListener");
    const harness = createHarness();
    const cleanupError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    (
      harness.controller as unknown as {
        clearInteractionState: () => void;
      }
    ).clearInteractionState = () => {
      throw new Error("interaction cleanup failed");
    };

    expect(() => harness.cleanup()).not.toThrow();
    expect(removeEventListener).toHaveBeenCalledWith(
      "pointerdown",
      expect.any(Function),
      true,
    );
    expect(cleanupError).toHaveBeenCalledWith(
      "Property Order: failed to clear a drag interaction",
      expect.objectContaining({ message: "interaction cleanup failed" }),
    );
  });

  it("releases a closing window owner even when its interaction cleanup throws", () => {
    const harness = createHarness();
    const openedWindow = new HappyDomWindow();
    const removeEventListener = vi.spyOn(openedWindow.document, "removeEventListener");
    harness.openWorkspaceWindow(openedWindow as unknown as Window);
    (
      harness.controller as unknown as {
        clearInteractionForDocument: () => void;
      }
    ).clearInteractionForDocument = () => {
      throw new Error("window interaction cleanup failed");
    };

    expect(() => harness.closeWorkspaceWindow(openedWindow as unknown as Window)).toThrow(
      "window interaction cleanup failed",
    );
    expect(removeEventListener).toHaveBeenCalledWith(
      "pointerdown",
      expect.any(Function),
      true,
    );
    harness.cleanup();
  });

  it("continues interaction cleanup after one DOM resource fails", () => {
    const harness = createHarness();
    const preview = document.createElement("div");
    const indicator = document.createElement("div");
    const removeIndicator = vi.spyOn(indicator, "remove");
    vi.spyOn(preview, "remove").mockImplementation(() => {
      throw new Error("preview removal failed");
    });
    const interactionError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    (
      harness.controller as unknown as {
        clearInteractionState: () => void;
        dragState: {
          context: { pill: HTMLElement };
          document: Document;
          indicatorElement: HTMLElement;
          invalidTarget: null;
          previewElement: HTMLElement;
        } | null;
      }
    ).dragState = {
      context: { pill: harness.pill },
      document,
      indicatorElement: indicator,
      invalidTarget: null,
      previewElement: preview,
    };

    expect(() =>
      (
        harness.controller as unknown as {
          clearInteractionState: () => void;
        }
      ).clearInteractionState(),
    ).not.toThrow();
    expect(removeIndicator).toHaveBeenCalledOnce();
    expect(interactionError).toHaveBeenCalledWith(
      "Property Order: failed to release a drag interaction resource",
      expect.objectContaining({ message: "preview removal failed" }),
    );
    harness.cleanup();
  });

  it("captures touchmove non-passively only for a touch interaction", () => {
    const addEventListener = vi.spyOn(document, "addEventListener");
    const removeEventListener = vi.spyOn(document, "removeEventListener");
    const harness = createHarness();

    expect(addEventListener).not.toHaveBeenCalledWith(
      "touchmove",
      expect.any(Function),
      expect.anything(),
    );
    dispatchPointer(harness.pill, "pointerdown", 10, "touch");
    expect(addEventListener).toHaveBeenCalledWith("touchmove", expect.any(Function), {
      capture: true,
      passive: false,
    });
    harness.cleanup();
    expect(removeEventListener).toHaveBeenCalledWith("touchmove", expect.any(Function), {
      capture: true,
      passive: false,
    });
  });

  it("offers only the host menu for mobile pills outside Markdown panes", () => {
    Platform.isMobileApp = true;
    const harness = createHarness();
    const sidebar = harness.container.closest(".metadata-container")!.cloneNode(true) as HTMLElement;
    document.body.append(sidebar);
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    sidebar.querySelector(".multi-select-pill")!.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(menuHarness.forEvent).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("adds the default reorder-or-move action without suppressing the native mobile menu", () => {
    Platform.isMobileApp = true;
    const harness = createHarness();
    const hostContextMenu = vi.fn();
    document.addEventListener("contextmenu", hostContextMenu);
    const contextMenu = new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
    });

    expect(harness.pill.dispatchEvent(contextMenu)).toBe(true);
    expect(contextMenu.defaultPrevented).toBe(false);
    expect(hostContextMenu).toHaveBeenCalledTimes(1);
    expect(menuHarness.forEvent).toHaveBeenCalledWith(contextMenu);
    expect(menuHarness.items).toHaveLength(1);
    expect(menuHarness.items[0]).toMatchObject({
      icon: "move",
      title: "Reorder or move",
    });

    document.removeEventListener("contextmenu", hostContextMenu);
    harness.cleanup();
  });

  it("uses the reorder-only label when mobile cross-property drag is disabled", () => {
    Platform.isMobileApp = true;
    const harness = createHarness();
    harness.settings.enableCrossPropertyDrag = false;

    harness.pill.dispatchEvent(
      new MouseEvent("contextmenu", {
        bubbles: true,
        cancelable: true,
      }),
    );

    expect(menuHarness.items[0]?.title).toBe("Reorder");
    harness.cleanup();
  });

  it("starts mobile drag from the next movement after the native menu action", () => {
    Platform.isMobileApp = true;
    installRafHarness();
    const harness = createHarness();

    harness.pill.dispatchEvent(
      new MouseEvent("contextmenu", {
        bubbles: true,
        cancelable: true,
      }),
    );
    menuHarness.items[0]?.click();

    expect(harness.pill.classList.contains("property-order-mobile-reorder-armed")).toBe(true);
    expect(noticeSpy).toHaveBeenCalledWith(
      "Property Order: drag the selected value now. Tap elsewhere or wait to cancel.",
    );

    dispatchPointer(harness.pill, "pointerdown", 10, "touch");
    dispatchPointer(document, "pointermove", 16, "touch");

    expect(document.querySelector(".property-order-drag-preview")).not.toBeNull();
    expect(harness.pill.classList.contains("property-order-mobile-reorder-armed")).toBe(false);

    dispatchPointer(document, "pointerup", 16, "touch");
    harness.cleanup();
  });

  it("does not drag an unarmed mobile value", () => {
    Platform.isMobileApp = true;
    const harness = createHarness();

    dispatchPointer(harness.pill, "pointerdown", 10, "touch");
    dispatchPointer(document, "pointermove", 250, "touch");

    expect(document.querySelector(".property-order-drag-preview")).toBeNull();

    harness.cleanup();
  });

  it("keeps the armed mobile gesture out of host touch navigation", () => {
    Platform.isMobileApp = true;
    installRafHarness();
    const harness = createHarness();
    const hostTouch = vi.fn();
    document.body.addEventListener("touchstart", hostTouch);
    document.body.addEventListener("touchmove", hostTouch);
    const touch = (type: string) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      harness.pill.dispatchEvent(event);
      return event;
    };
    expect(touch("touchstart").defaultPrevented).toBe(false);
    expect(hostTouch).toHaveBeenCalledOnce();
    hostTouch.mockClear();
    harness.pill.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    menuHarness.items[0]?.click();
    dispatchPointer(harness.pill, "pointerdown", 10, "touch");
    expect(touch("touchstart").defaultPrevented).toBe(true);
    dispatchPointer(document, "pointermove", 16, "touch");
    expect(touch("touchmove").defaultPrevented).toBe(true);
    expect(hostTouch).not.toHaveBeenCalled();
    dispatchPointer(document, "pointercancel", 16, "touch");
    expect(touch("touchstart").defaultPrevented).toBe(false);
    expect(hostTouch).toHaveBeenCalledOnce();
    document.body.removeEventListener("touchstart", hostTouch);
    document.body.removeEventListener("touchmove", hostTouch);
    harness.cleanup();
  });

  it("cancels mobile reorder mode on another tap, Escape, or timeout", () => {
    Platform.isMobileApp = true;
    vi.useFakeTimers();
    const harness = createHarness();
    const contextMenu = () => {
      harness.pill.dispatchEvent(
        new MouseEvent("contextmenu", {
          bubbles: true,
          cancelable: true,
        }),
      );
      menuHarness.items.at(-1)?.click();
    };

    contextMenu();
    dispatchPointer(document.body, "pointerdown", 10, "touch");
    expect(harness.pill.classList.contains("property-order-mobile-reorder-armed")).toBe(false);

    contextMenu();
    document.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Escape" }));
    expect(harness.pill.classList.contains("property-order-mobile-reorder-armed")).toBe(false);

    contextMenu();
    vi.advanceTimersByTime(MOBILE_REORDER_ARM_TIMEOUT_MS);
    expect(harness.pill.classList.contains("property-order-mobile-reorder-armed")).toBe(false);

    harness.cleanup();
  });

  it("suppresses a second native menu only during the armed mobile gesture", () => {
    Platform.isMobileApp = true;
    const harness = createHarness();
    harness.pill.dispatchEvent(
      new MouseEvent("contextmenu", {
        bubbles: true,
        cancelable: true,
      }),
    );
    menuHarness.items[0]?.click();
    dispatchPointer(harness.pill, "pointerdown", 10, "touch");
    const hostContextMenu = vi.fn();
    document.addEventListener("contextmenu", hostContextMenu);
    const secondMenu = new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
    });

    expect(harness.pill.dispatchEvent(secondMenu)).toBe(false);
    expect(secondMenu.defaultPrevented).toBe(true);
    expect(hostContextMenu).not.toHaveBeenCalled();

    document.removeEventListener("contextmenu", hostContextMenu);
    harness.cleanup();
  });

  it("allows native touch scrolling before long press and suppresses it during drag", () => {
    vi.useFakeTimers();
    installRafHarness();
    const harness = createHarness();

    dispatchPointer(harness.pill, "pointerdown", 10, "touch");
    dispatchPointer(document, "pointermove", 14, "touch");
    expect(dispatchTouchMove(document).defaultPrevented).toBe(false);

    vi.advanceTimersByTime(TOUCH_LONG_PRESS_MS);
    expect(document.querySelector(".property-order-drag-preview")).not.toBeNull();
    expect(dispatchTouchMove(document).defaultPrevented).toBe(true);

    harness.cleanup();
  });

  it.each(["touch", "pen"] as const)("suppresses the native value context menu during a %s long press", (pointerType) => {
    vi.useFakeTimers();
    installRafHarness();
    const harness = createHarness();
    const otherWindow = new HappyDomWindow();
    const hostContextMenu = vi.fn();
    document.addEventListener("contextmenu", hostContextMenu);
    harness.openWorkspaceWindow(otherWindow as unknown as Window);

    try {
      dispatchPointer(harness.pill, "pointerdown", 10, pointerType);
      vi.advanceTimersByTime(TOUCH_LONG_PRESS_MS);
      const contextMenu = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
      expect(harness.pill.dispatchEvent(contextMenu)).toBe(false);
      expect(contextMenu.defaultPrevented).toBe(true);
      expect(hostContextMenu).not.toHaveBeenCalled();

      const otherMenu = new otherWindow.MouseEvent("contextmenu", { bubbles: true, cancelable: true });
      expect(otherWindow.document.body.dispatchEvent(otherMenu)).toBe(true);
      expect(otherMenu.defaultPrevented).toBe(false);
    } finally {
      document.removeEventListener("contextmenu", hostContextMenu);
      harness.cleanup();
      otherWindow.close();
    }
  });

  it("preserves ordinary mouse context menus", () => {
    const harness = createHarness();
    const contextMenu = new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
    });

    expect(harness.pill.dispatchEvent(contextMenu)).toBe(true);
    expect(contextMenu.defaultPrevented).toBe(false);

    harness.cleanup();
  });

  it("keeps touchmove native after pre-long-press movement cancels the press", () => {
    vi.useFakeTimers();
    const harness = createHarness();

    dispatchPointer(harness.pill, "pointerdown", 10, "touch");
    dispatchPointer(document, "pointermove", 25, "touch");
    expect(dispatchTouchMove(document).defaultPrevented).toBe(false);
    vi.advanceTimersByTime(TOUCH_LONG_PRESS_MS);
    expect(document.querySelector(".property-order-drag-preview")).toBeNull();

    harness.cleanup();
  });

  it("cancels and removes drag presentation when the source Properties DOM disappears", () => {
    const raf = installRafHarness();
    const harness = createHarness();

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    expect(document.querySelector(".property-order-drag-preview")).not.toBeNull();

    harness.container.closest(".metadata-container")?.remove();
    raf.flush();

    expect(document.querySelector(".property-order-drag-preview")).toBeNull();
    expect(document.querySelector(".property-order-drop-indicator")).toBeNull();
    expect(document.body.classList.contains("property-order-drag-cursor-active")).toBe(false);
    expect(harness.pill.hasAttribute("draggable")).toBe(false);
    harness.cleanup();
  });

  it("removes drag preview, indicator, live status, and cursor on cancel or Escape", () => {
    const raf = installRafHarness();
    const harness = createHarness();
    const startDrag = () => {
      dispatchPointer(harness.pill, "pointerdown", 10);
      dispatchPointer(document, "pointermove", 250);
      raf.flush();

      expect(document.querySelector(".property-order-drag-preview")).not.toBeNull();
      expect(document.querySelector(".property-order-drop-indicator")).not.toBeNull();
      expect(document.querySelector(".property-order-drag-status")).not.toBeNull();
      expect(document.body.classList.contains("property-order-drag-cursor-active")).toBe(true);
    };
    const expectCleared = () => {
      expect(document.querySelector(".property-order-drag-preview")).toBeNull();
      expect(document.querySelector(".property-order-drop-indicator")).toBeNull();
      expect(document.querySelector(".property-order-drag-status")).toBeNull();
      expect(document.body.classList.contains("property-order-drag-cursor-active")).toBe(false);
      expect(harness.pill.classList.contains("property-order-dragging")).toBe(false);
    };

    startDrag();
    dispatchPointer(document, "pointercancel", 250);
    expectCleared();

    startDrag();
    document.dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Escape" }),
    );
    expectCleared();

    harness.cleanup();
  });

  it("uses a disabled value-drag setting on the next pointer event", () => {
    installRafHarness();
    const harness = createHarness();

    dispatchPointer(harness.pill, "pointerdown", 10);
    expect(harness.pill.getAttribute("draggable")).toBe("false");

    harness.settings.enablePropertyValueDrag = false;
    dispatchPointer(document, "pointermove", 250);

    expect(harness.pill.hasAttribute("draggable")).toBe(false);
    expect(document.querySelector(".property-order-drag-preview")).toBeNull();
    expect(document.body.classList.contains("property-order-drag-cursor-active")).toBe(false);
    harness.cleanup();
  });

  it("does not register a newly opened document after controller cleanup", () => {
    const harness = createHarness();
    const openedWindow = new HappyDomWindow();
    const addEventListener = vi.spyOn(openedWindow.document, "addEventListener");

    harness.openWorkspaceWindow(openedWindow as unknown as Window);
    expect(addEventListener).toHaveBeenCalledWith("pointerdown", expect.any(Function), true);
    harness.cleanup();
    const callCountAfterCleanup = addEventListener.mock.calls.length;
    harness.openWorkspaceWindow(openedWindow as unknown as Window);

    expect(addEventListener).toHaveBeenCalledTimes(callCountAfterCleanup);
    openedWindow.close();
  });

  it("unbinds only a closed workspace window while keeping the main document active", async () => {
    installRafHarness();
    const harness = createHarness();
    const openedWindow = new HappyDomWindow();
    const removeDocumentEvent = vi.spyOn(openedWindow.document, "removeEventListener");
    const removeWindowEvent = vi.spyOn(openedWindow, "removeEventListener");

    harness.openWorkspaceWindow(openedWindow as unknown as Window);
    harness.closeWorkspaceWindow(openedWindow as unknown as Window);

    expect(removeDocumentEvent).toHaveBeenCalledWith("pointerdown", expect.any(Function), true);
    expect(removeWindowEvent).toHaveBeenCalledWith("blur", expect.any(Function));

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);

    await waitForDragFinish();
    expect(harness.editor.transaction).toHaveBeenCalledTimes(1);
    harness.cleanup();
    openedWindow.close();
  });

  it("ignores blur from a different workspace window during an active drag", async () => {
    installRafHarness();
    const harness = createHarness();
    const openedWindow = new HappyDomWindow();

    harness.openWorkspaceWindow(openedWindow as unknown as Window);
    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    openedWindow.dispatchEvent(new openedWindow.Event("blur"));

    expect(document.querySelector(".property-order-drag-preview")).not.toBeNull();
    dispatchPointer(document, "pointerup", 250);
    await waitForDragFinish();
    expect(harness.editor.transaction).toHaveBeenCalledTimes(1);
    harness.cleanup();
    openedWindow.close();
  });

  it("does not start a drag from a pointer move in another workspace window", () => {
    const raf = installRafHarness();
    const harness = createHarness();
    const openedWindow = new HappyDomWindow();
    harness.openWorkspaceWindow(openedWindow as unknown as Window);

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(openedWindow.document as unknown as Document, "pointermove", 250);
    raf.flush();

    expect(document.querySelector(".property-order-drag-preview")).toBeNull();
    expect(harness.editor.transaction).not.toHaveBeenCalled();
    harness.cleanup();
    openedWindow.close();
  });

  it.each(["pointerup", "pointercancel"] as const)(
    "keeps another workspace window's %s out of the active drag",
    async (type) => {
      const raf = installRafHarness();
      const harness = createHarness();
      const openedWindow = new HappyDomWindow();
      harness.openWorkspaceWindow(openedWindow as unknown as Window);

      dispatchPointer(harness.pill, "pointerdown", 10);
      dispatchPointer(document, "pointermove", 250);
      raf.flush();
      dispatchPointer(openedWindow.document as unknown as Document, type, 250);
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));

      expect(harness.editor.transaction).not.toHaveBeenCalled();
      expect(document.querySelector(".property-order-drag-preview")).not.toBeNull();
      dispatchPointer(document, "pointerup", 250);
      await waitForDragFinish();
      expect(harness.editor.transaction).toHaveBeenCalledOnce();
      harness.cleanup();
      openedWindow.close();
    },
  );

  it("cancels an active drag when its own window loses focus", () => {
    installRafHarness();
    const harness = createHarness();

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    window.dispatchEvent(new Event("blur"));

    expect(document.querySelector(".property-order-drag-preview")).toBeNull();
    expect(document.querySelector(".property-order-drop-indicator")).toBeNull();
    expect(document.body.classList.contains("property-order-drag-cursor-active")).toBe(false);
    dispatchPointer(document, "pointerup", 250);
    expect(harness.editor.transaction).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("cancels an active interaction when its workspace window closes", () => {
    installRafHarness();
    const harness = createHarness();

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    expect(document.querySelector(".property-order-drag-preview")).not.toBeNull();

    harness.closeWorkspaceWindow(window);

    expect(document.querySelector(".property-order-drag-preview")).toBeNull();
    expect(document.querySelector(".property-order-drop-indicator")).toBeNull();
    expect(document.body.classList.contains("property-order-drag-cursor-active")).toBe(false);
    expect(harness.pill.hasAttribute("draggable")).toBe(false);
    dispatchPointer(document, "pointerup", 250);
    expect(harness.editor.transaction).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("does not write when the pane file changes before drop", async () => {
    const raf = installRafHarness();
    const harness = createHarness();

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    raf.flush();
    harness.leaf.view.file = { path: "Other.md" } as TFile;
    dispatchPointer(document, "pointerup", 250);
    await Promise.resolve();
    await Promise.resolve();

    expect(harness.editor.transaction).not.toHaveBeenCalled();
    expect(noticeSpy).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".property-order-drag-preview")).toBeNull();
    harness.cleanup();
  });

  it("does not write when the pane editor changes before drop", async () => {
    installRafHarness();
    const harness = createHarness();

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    harness.leaf.view.editor = createEditorHarness(harness.editor.getContent()).instance;
    dispatchPointer(document, "pointerup", 250);

    await vi.waitFor(() => expect(noticeSpy).toHaveBeenCalledTimes(1));
    expect(harness.editor.transaction).not.toHaveBeenCalled();
    expect(harness.editor.getContent()).toBe("---\nflow: [alpha, beta]\n---\n");
    harness.cleanup();
  });

  it.each([
    ["source", 240],
    ["destination", 375],
  ] as const)("does not write through an overlay covering the %s property", async (_target, releaseX) => {
    const harness = createHarness();
    harness.settings.enableCrossPropertyDrag = true;
    harness.frontmatter.destination = [];
    const original = "---\nflow: [alpha, beta]\ndestination: []\n---\n";
    harness.editor.setContent(original);
    addEmptyListProperty(harness, "destination", 310, 450);
    const overlay = document.createElement("div");
    harness.leaf.containerEl.append(overlay);
    vi.mocked(document.elementFromPoint).mockImplementation((x) => x < 120 ? harness.pill : overlay);

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(harness.pill, "pointermove", 30);
    dispatchPointer(overlay, "pointerup", releaseX);
    await waitForDragFinish();

    expect(harness.editor.transaction).not.toHaveBeenCalled();
    expect(harness.leaf.view.requestSave).not.toHaveBeenCalled();
    expect(harness.editor.getContent()).toBe(original);
    harness.cleanup();
  });

  it("uses the release coordinates before a pending animation frame runs", async () => {
    installRafHarness();
    const harness = createHarness();

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);

    await waitForDragFinish();
    expect(harness.editor.transaction).toHaveBeenCalledTimes(1);
    await vi.waitFor(() =>
      expect(document.querySelector(".property-order-drag-preview")).toBeNull(),
    );
    harness.cleanup();
  });

  it("commits one transaction when the same release is delivered twice", async () => {
    installRafHarness();
    const harness = createHarness();

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);
    dispatchPointer(document, "pointerup", 250);

    await waitForDragFinish();
    expect(harness.editor.transaction).toHaveBeenCalledTimes(1);
    expect(harness.leaf.view.requestSave).toHaveBeenCalledTimes(1);
    expect(harness.editor.getContent()).toBe("---\nflow: [beta, alpha]\n---\n");
    expect(noticeSpy).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("still schedules an exact commit when window blur clears only the drag UI", async () => {
    installRafHarness();
    const harness = createHarness();
    const applyTransaction = harness.editor.transaction.getMockImplementation() as
      | ((transaction: EditorTransaction) => void)
      | undefined;
    harness.editor.transaction.mockImplementation((transaction: EditorTransaction) => {
      applyTransaction?.(transaction);
      window.dispatchEvent(new Event("blur"));
    });

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);

    await vi.waitFor(() => expect(harness.leaf.view.requestSave).toHaveBeenCalledTimes(1));
    expect(harness.editor.getContent()).toBe("---\nflow: [beta, alpha]\n---\n");
    expect(harness.leaf.view.setViewData).toHaveBeenCalledWith(
      "---\nflow: [beta, alpha]\n---\n",
      false,
    );
    expect(noticeSpy).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("keeps the Properties DOM unchanged when the host ignores the transaction", async () => {
    installRafHarness();
    const harness = createHarness();
    harness.editor.transaction.mockImplementation(() => undefined);
    const originalPills = Array.from(harness.container.children);

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);

    await vi.waitFor(() => expect(noticeSpy).toHaveBeenCalledTimes(1));
    expect(noticeSpy).toHaveBeenCalledWith(
      "Property Order: could not reorder property values. Try again.",
    );
    expect(harness.editor.getContent()).toBe("---\nflow: [alpha, beta]\n---\n");
    expect(Array.from(harness.container.children)).toEqual(originalPills);
    expect(harness.editor.focus).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("reports a critical divergence when the host applies only one move change", async () => {
    const raf = installRafHarness();
    const harness = createHarness();
    harness.frontmatter.target = ["existing"];
    harness.editor.setContent("---\nflow: [alpha, beta]\ntarget: [existing]\n---\n");
    addScalarBackedListProperty(harness, "target", "existing");
    const applyTransaction = harness.editor.transaction.getMockImplementation() as
      | ((transaction: EditorTransaction) => void)
      | undefined;
    harness.editor.transaction.mockImplementation((transaction: EditorTransaction) => {
      const firstChange = transaction.changes?.[0];
      applyTransaction?.({ changes: firstChange == null ? [] : [firstChange] });
    });

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 550);
    raf.flush();
    dispatchPointer(document, "pointerup", 550);

    await vi.waitFor(() => expect(noticeSpy).toHaveBeenCalledTimes(1));
    expect(noticeSpy).toHaveBeenCalledWith(
      "Property Order: the editor returned an unexpected result. Check the note in Source mode before continuing.",
    );
    expect(harness.editor.transaction).toHaveBeenCalledTimes(1);
    expect(harness.editor.getContent()).not.toBe(
      "---\nflow: [alpha, beta]\ntarget: [existing]\n---\n",
    );
    expect(harness.editor.getContent()).not.toBe(
      "---\nflow: [beta]\ntarget: [existing, alpha]\n---\n",
    );
    harness.cleanup();
  });

  it("refuses to start from a Properties row whose displayed values are stale", () => {
    installRafHarness();
    const harness = createHarness();
    const pills = harness.container.querySelectorAll<HTMLElement>(".multi-select-pill");
    if (pills[0] != null && pills[1] != null) {
      pills[0].textContent = "beta";
      pills[1].textContent = "alpha";
    }

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);

    expect(harness.editor.transaction).not.toHaveBeenCalled();
    expect(noticeSpy).toHaveBeenCalledWith(
      "Property Order: the Properties panel no longer matches the note. Reopen the note before moving more values.",
    );
    expect(document.querySelector(".property-order-drag-preview")).toBeNull();
    harness.cleanup();
  });

  it("requires the visible pill order to match YAML", () => {
    installRafHarness();
    const harness = createHarness();
    const pills = harness.container.querySelectorAll<HTMLElement>(".multi-select-pill");
    if (pills[0] != null && pills[1] != null) {
      harness.container.insertBefore(pills[1], pills[0]);
    }
    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);

    expect(harness.editor.transaction).not.toHaveBeenCalled();
    expect(noticeSpy).toHaveBeenCalledWith(
      "Property Order: the Properties panel no longer matches the note. Reopen the note before moving more values.",
    );
    expect(document.querySelector(".property-order-drag-preview")).toBeNull();
    harness.cleanup();
  });

  it("aborts instead of rebinding the source index when the host reorders pills", () => {
    const raf = installRafHarness();
    const harness = createHarness();

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    harness.container.appendChild(harness.pill);
    raf.flush();
    dispatchPointer(document, "pointerup", 250);

    expect(harness.editor.transaction).not.toHaveBeenCalled();
    expect(document.querySelector(".property-order-drag-preview")).toBeNull();
    harness.cleanup();
  });

  it("aborts when the host reuses the source row for another property key", () => {
    const raf = installRafHarness();
    const harness = createHarness();
    const sourceProperty = harness.container.closest<HTMLElement>(".metadata-property");

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    if (sourceProperty != null) {
      sourceProperty.dataset.propertyKey = "reused";
    }
    raf.flush();
    dispatchPointer(document, "pointerup", 250);

    expect(harness.editor.transaction).not.toHaveBeenCalled();
    expect(document.querySelector(".property-order-drag-preview")).toBeNull();
    harness.cleanup();
  });

  it("does not skip DOM alignment when unrelated body content changes", async () => {
    const raf = installRafHarness();
    const harness = createHarness();

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    harness.editor.setContent("---\nflow: [alpha, beta]\n---\nlatest body\n");
    harness.container.appendChild(harness.pill);
    raf.flush();
    dispatchPointer(document, "pointerup", 250);

    await vi.waitFor(() => expect(document.querySelector(".property-order-drag-preview")).toBeNull());
    expect(harness.editor.transaction).not.toHaveBeenCalled();
    expect(harness.editor.getContent()).toBe("---\nflow: [alpha, beta]\n---\nlatest body\n");
    harness.cleanup();
  });

  it("uses aligned editor and Properties values even when Metadata Cache is stale", async () => {
    installRafHarness();
    const harness = createHarness();
    harness.frontmatter.flow = ["cached-alpha", "cached-beta"];

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);

    await waitForDragFinish();
    expect(harness.editor.transaction).toHaveBeenCalledTimes(1);
    expect(harness.editor.getContent()).toBe("---\nflow: [beta, alpha]\n---\n");
    harness.cleanup();
  });

  it("drags a rendered wiki link pill by proving its host link target", async () => {
    installRafHarness();
    const harness = createHarness();
    harness.editor.setContent('---\nflow: ["[[医院 A|医院]]", beta]\n---\n');
    harness.frontmatter.flow = ["[[医院 A|医院]]", "beta"];
    renderWikilinkPill(harness.pill, "医院 A", "医院");

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);

    await waitForDragFinish();
    expect(harness.editor.transaction).toHaveBeenCalledTimes(1);
    expect(harness.editor.getContent()).toBe('---\nflow: [beta, "[[医院 A|医院]]"]\n---\n');
    expect(noticeSpy).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("allows dragging a plain value when another list value is a rendered wiki link", async () => {
    installRafHarness();
    const harness = createHarness();
    harness.editor.setContent('---\nflow: ["[[医院 A|医院]]", beta]\n---\n');
    harness.frontmatter.flow = ["[[医院 A|医院]]", "beta"];
    renderWikilinkPill(harness.pill, "医院 A", "医院");
    const plainPill = harness.container.querySelectorAll<HTMLElement>(".multi-select-pill")[1];

    if (plainPill != null) {
      dispatchPointer(plainPill, "pointerdown", 10);
      dispatchPointer(document, "pointermove", 250);
      dispatchPointer(document, "pointerup", 250);
    }

    await waitForDragFinish();
    expect(noticeSpy).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("rejects a wiki link pill whose host target differs from YAML", async () => {
    installRafHarness();
    const harness = createHarness();
    harness.editor.setContent('---\nflow: ["[[医院 A|医院]]", beta]\n---\n');
    harness.frontmatter.flow = ["[[医院 A|医院]]", "beta"];
    renderWikilinkPill(harness.pill, "医院 B", "医院");

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);

    await vi.waitFor(() => expect(noticeSpy).toHaveBeenCalledTimes(1));
    expect(noticeSpy).toHaveBeenCalledWith(
      "Property Order: the Properties panel no longer matches the note. Reopen the note before moving more values.",
    );
    expect(harness.editor.transaction).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("refuses a target whose displayed order no longer matches YAML", async () => {
    const raf = installRafHarness();
    const harness = createHarness();
    harness.frontmatter.target = ["current"];
    harness.editor.setContent("---\nflow: [alpha, beta]\ntarget: [current]\n---\n");
    addScalarBackedListProperty(harness, "target", "stale");

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 550);
    raf.flush();
    dispatchPointer(document, "pointerup", 550);

    await vi.waitFor(() => expect(noticeSpy).toHaveBeenCalledTimes(1));
    expect(noticeSpy).toHaveBeenCalledWith(
      "Property Order: the Properties panel no longer matches the note. Reopen the note before moving more values.",
    );
    expect(harness.editor.transaction).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it.each(["hidden source", "hidden target", "ambiguous target"])(
    "cancels pointer writeback after a blur redraw (%s)",
    async (replacement) => {
      const raf = installRafHarness();
      const harness = createHarness();
      const original = "---\nflow: [alpha, beta]\ntarget: [current]\n---\n";
      harness.frontmatter.target = ["current"];
      harness.editor.setContent(original);
      const target = addScalarBackedListProperty(harness, "target", "current");
      const row = replacement === "hidden source"
        ? harness.container.closest<HTMLElement>(".metadata-property")!
        : target.property;
      const input = document.createElement("input");
      target.property.appendChild(input);
      const redraw = vi.fn(() => {
        row.after(row.cloneNode(true));
        if (replacement !== "ambiguous target") row.hidden = true;
      });
      input.addEventListener("blur", redraw, { once: true });

      dispatchPointer(harness.pill, "pointerdown", 10);
      dispatchPointer(document, "pointermove", 550);
      raf.flush();
      input.focus();
      dispatchPointer(document, "pointerup", 550);
      await waitForDragFinish();

      expect(redraw).toHaveBeenCalledOnce();
      expect(harness.editor.transaction).not.toHaveBeenCalled();
      expect(harness.editor.getContent()).toBe(original);
      expect(harness.leaf.view.requestSave).not.toHaveBeenCalled();
      harness.cleanup();
    },
  );

  it("revalidates the frozen source order after target blur side effects", async () => {
    const raf = installRafHarness();
    const harness = createHarness();
    harness.frontmatter.target = ["current"];
    harness.editor.setContent("---\nflow: [alpha, beta]\ntarget: [current]\n---\n");
    const target = addScalarBackedListProperty(harness, "target", "current");
    const targetInput = document.createElement("input");
    target.property.appendChild(targetInput);
    targetInput.addEventListener("blur", () => harness.container.appendChild(harness.pill));

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 550);
    raf.flush();
    targetInput.focus();
    dispatchPointer(document, "pointerup", 550);

    await vi.waitFor(() => expect(noticeSpy).toHaveBeenCalledTimes(1));
    expect(noticeSpy).toHaveBeenCalledWith(
      "Property Order: the note changed before the move was applied. Try again.",
    );
    expect(harness.editor.transaction).not.toHaveBeenCalled();
    expect(harness.editor.getContent()).toBe(
      "---\nflow: [alpha, beta]\ntarget: [current]\n---\n",
    );
    harness.cleanup();
  });

  it("accepts a committed result when the public host reload detaches the old pill", async () => {
    installRafHarness();
    const harness = createHarness();
    const applyTransaction = harness.editor.transaction.getMockImplementation() as
      | ((transaction: EditorTransaction) => void)
      | undefined;
    harness.editor.transaction.mockImplementation((transaction: EditorTransaction) => {
      applyTransaction?.(transaction);
      harness.pill.remove();
    });

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);

    await waitForDragFinish();
    expect(harness.editor.getContent()).toBe("---\nflow: [beta, alpha]\n---\n");
    expect(noticeSpy).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("reloads committed content through the public Markdown view", async () => {
    installRafHarness();
    const harness = createHarness();

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);

    await waitForDragFinish();
    expect(harness.editor.getContent()).toBe("---\nflow: [beta, alpha]\n---\n");
    expect(harness.leaf.view.setViewData).toHaveBeenCalledWith(
      "---\nflow: [beta, alpha]\n---\n",
      false,
    );
    expect(noticeSpy).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("routes an immediate undo to the Markdown editor and permits another drag", async () => {
    installRafHarness();
    const harness = createHarness();
    const originalContent = "---\nflow: [alpha, beta]\n---\n";
    const committedContent = "---\nflow: [beta, alpha]\n---\n";
    let redoWasRoutedToEditor = false;
    let undoWasRoutedToEditor = false;
    let scheduleImmediateUndo = true;
    harness.editor.editorSurface.addEventListener("keydown", (event) => {
      if (event.ctrlKey && event.key === "z") {
        if (event.shiftKey) {
          redoWasRoutedToEditor = document.activeElement === harness.editor.editorSurface;
          harness.editor.setContent(committedContent);
          rerenderHostListProperties(harness.leaf.containerEl, committedContent);
          return;
        }

        undoWasRoutedToEditor = document.activeElement === harness.editor.editorSurface;
        harness.editor.setContent(originalContent);
        rerenderHostListProperties(harness.leaf.containerEl, originalContent);
      }
    });
    harness.leaf.view.setViewData = vi.fn((nextContent: string) => {
      harness.editor.setContent(nextContent);
      rerenderHostListProperties(harness.leaf.containerEl, nextContent);

      if (scheduleImmediateUndo) {
        scheduleImmediateUndo = false;
        window.setTimeout(() => {
          harness.editor.editorSurface.dispatchEvent(
            new KeyboardEvent("keydown", {
              bubbles: true,
              cancelable: true,
              ctrlKey: true,
              key: "z",
            }),
          );
        }, 0);
      }
    });

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);

    await waitForDragFinish();
    expect(undoWasRoutedToEditor).toBe(true);
    expect(harness.editor.getContent()).toBe(originalContent);
    expect(
      Array.from(
        harness.leaf.containerEl.querySelectorAll<HTMLElement>(".multi-select-pill"),
      ).map((pill) => pill.textContent),
    ).toEqual(["alpha", "beta"]);
    expect(noticeSpy).not.toHaveBeenCalled();

    harness.editor.editorSurface.dispatchEvent(
      new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        ctrlKey: true,
        key: "z",
        shiftKey: true,
      }),
    );
    expect(redoWasRoutedToEditor).toBe(true);
    expect(harness.editor.getContent()).toBe(committedContent);
    expect(
      Array.from(
        harness.leaf.containerEl.querySelectorAll<HTMLElement>(".multi-select-pill"),
      ).map((pill) => pill.textContent),
    ).toEqual(["beta", "alpha"]);

    harness.editor.editorSurface.dispatchEvent(
      new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        ctrlKey: true,
        key: "z",
      }),
    );
    expect(harness.editor.getContent()).toBe(originalContent);
    expect(
      Array.from(
        harness.leaf.containerEl.querySelectorAll<HTMLElement>(".multi-select-pill"),
      ).map((pill) => pill.textContent),
    ).toEqual(["alpha", "beta"]);

    const nextSource = harness.leaf.containerEl.querySelector<HTMLElement>(
      ".multi-select-pill",
    );
    expect(nextSource).not.toBeNull();
    dispatchPointer(nextSource!, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);

    await waitForDragFinish();
    expect(harness.editor.getContent()).toBe("---\nflow: [beta, alpha]\n---\n");
    expect(harness.editor.transaction).toHaveBeenCalledTimes(2);
    expect(noticeSpy).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("reconciles delayed undo and redo editor changes without another transaction", async () => {
    installRafHarness();
    const harness = createHarness();
    const originalContent = "---\nflow: [alpha, beta]\n---\n";
    const committedContent = "---\nflow: [beta, alpha]\n---\n";
    const metadataContainer = harness.leaf.containerEl.querySelector<HTMLElement>(
      ".metadata-container",
    );
    const synchronize = vi.fn((properties: Record<string, unknown>) => {
      const values = properties.flow;
      const content =
        Array.isArray(values) && values[0] === "beta" ? committedContent : originalContent;
      rerenderHostListProperties(harness.leaf.containerEl, content);
    });
    Object.assign(harness.leaf.view, {
      getFile: () => harness.file,
      metadataEditor: {
        containerEl: metadataContainer,
        owner: harness.leaf.view,
        synchronize,
      },
    });
    vi.mocked(parseYaml).mockImplementation((body: string) =>
      body.includes("[beta, alpha]")
        ? { flow: ["beta", "alpha"] }
        : { flow: ["alpha", "beta"] },
    );

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);

    await waitForDragFinish();
    expect(harness.editor.getContent()).toBe(committedContent);
    expect(synchronize).not.toHaveBeenCalled();

    harness.editorChange({} as Editor);
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    expect(synchronize).not.toHaveBeenCalled();

    harness.editor.setContent(originalContent);
    harness.editorChange();

    await vi.waitFor(() => expect(synchronize).toHaveBeenCalledTimes(1));
    expect(
      Array.from(
        harness.leaf.containerEl.querySelectorAll<HTMLElement>(".multi-select-pill"),
      ).map((pill) => pill.textContent),
    ).toEqual(["alpha", "beta"]);

    harness.editor.setContent(committedContent);
    harness.editorChange();

    await vi.waitFor(() => expect(synchronize).toHaveBeenCalledTimes(2));
    expect(
      Array.from(
        harness.leaf.containerEl.querySelectorAll<HTMLElement>(".multi-select-pill"),
      ).map((pill) => pill.textContent),
    ).toEqual(["beta", "alpha"]);
    expect(harness.editor.transaction).toHaveBeenCalledTimes(1);
    expect(harness.leaf.view.requestSave).toHaveBeenCalledTimes(1);
    expect(noticeSpy).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("invalidates delayed post-drag reconciliation after a third editor state", async () => {
    installRafHarness();
    const harness = createHarness();
    const originalContent = "---\nflow: [alpha, beta]\n---\n";
    const metadataContainer = harness.leaf.containerEl.querySelector<HTMLElement>(
      ".metadata-container",
    );
    const synchronize = vi.fn();
    Object.assign(harness.leaf.view, {
      getFile: () => harness.file,
      metadataEditor: {
        containerEl: metadataContainer,
        owner: harness.leaf.view,
        synchronize,
      },
    });
    vi.mocked(parseYaml).mockReturnValue({ flow: ["alpha", "beta"] });

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);
    await waitForDragFinish();

    harness.editor.setContent("---\nflow: [external]\n---\n");
    harness.editorChange();
    harness.editor.setContent(originalContent);
    harness.editorChange();
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));

    expect(synchronize).not.toHaveBeenCalled();
    expect(harness.editor.transaction).toHaveBeenCalledTimes(1);
    expect(harness.leaf.view.requestSave).toHaveBeenCalledTimes(1);
    harness.cleanup();
  });

  it("repairs host focus loss after Properties reconstruction", async () => {
    installRafHarness();
    const harness = createHarness();
    const hostInput = document.createElement("div");
    hostInput.className = "multi-select-input";
    hostInput.contentEditable = "true";
    hostInput.tabIndex = 0;
    harness.container.closest(".metadata-property")?.appendChild(hostInput);
    harness.leaf.view.setViewData = vi.fn((nextContent: string) => {
      harness.editor.setContent(nextContent);
      rerenderHostListProperties(harness.leaf.containerEl, nextContent);
      window.setTimeout(() => hostInput.focus(), 0);
    });

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);

    await waitForDragFinish();
    expect(harness.editor.focus).toHaveBeenCalledTimes(2);
    expect(document.activeElement).toBe(harness.editor.editorSurface);
    expect(noticeSpy).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("replaces pre-drag focus when the drag itself is the latest user intent", async () => {
    installRafHarness();
    const harness = createHarness();
    const previouslyFocusedInput = document.createElement("input");
    document.body.appendChild(previouslyFocusedInput);
    previouslyFocusedInput.focus();

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);

    await waitForDragFinish();
    expect(harness.editor.focus).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(harness.editor.editorSurface);
    expect(noticeSpy).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("keeps an exact commit successful when editor focus restoration throws", async () => {
    installRafHarness();
    const harness = createHarness();
    const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    harness.editor.focus.mockImplementation(() => {
      throw new Error("focus unavailable");
    });

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);

    await waitForDragFinish();
    expect(harness.editor.getContent()).toBe("---\nflow: [beta, alpha]\n---\n");
    expect(harness.editor.focus).toHaveBeenCalled();
    expect(warning).toHaveBeenCalledWith(
      "Property Order: failed to restore the Markdown editor focus",
      expect.any(Error),
    );
    expect(noticeSpy).not.toHaveBeenCalled();
    warning.mockRestore();
    harness.cleanup();
  });

  it("does not reclaim focus after the user deliberately focuses another control", async () => {
    installRafHarness();
    const harness = createHarness();
    const outsideInput = document.createElement("input");
    document.body.appendChild(outsideInput);
    harness.leaf.view.setViewData = vi.fn((nextContent: string) => {
      harness.editor.setContent(nextContent);
      rerenderHostListProperties(harness.leaf.containerEl, nextContent);
      window.setTimeout(() => {
        dispatchPointer(outsideInput, "pointerdown", 700);
        outsideInput.focus();
      }, 0);
    });

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);

    await waitForDragFinish();
    expect(harness.editor.focus).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(outsideInput);
    expect(noticeSpy).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("does not take focus when the user moves it before commit settlement", async () => {
    installRafHarness();
    const harness = createHarness();
    const outsideInput = document.createElement("input");
    document.body.appendChild(outsideInput);
    const applyTransaction = harness.editor.transaction.getMockImplementation() as
      | ((transaction: EditorTransaction) => void)
      | undefined;
    harness.editor.transaction.mockImplementation((transaction: EditorTransaction) => {
      applyTransaction?.(transaction);
      window.setTimeout(() => {
        dispatchPointer(outsideInput, "pointerdown", 700);
        outsideInput.focus();
      }, 0);
    });

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);

    await waitForDragFinish();
    expect(harness.editor.getContent()).toBe("---\nflow: [beta, alpha]\n---\n");
    expect(harness.editor.focus).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(outsideInput);
    expect(noticeSpy).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("does not force editor focus for a same-slot no-op", async () => {
    const raf = installRafHarness();
    const harness = createHarness();
    const outsideInput = document.createElement("input");
    document.body.appendChild(outsideInput);
    outsideInput.focus();

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 20);
    raf.flush();
    dispatchPointer(document, "pointerup", 20);

    await waitForDragFinish();
    expect(harness.editor.transaction).not.toHaveBeenCalled();
    expect(harness.editor.focus).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(outsideInput);
    harness.cleanup();
  });

  it("consumes the trailing native click after a completed drag", async () => {
    installRafHarness();
    const harness = createHarness();
    const input = document.createElement("div");
    input.className = "multi-select-input";
    input.contentEditable = "true";
    input.tabIndex = 0;
    harness.container.appendChild(input);
    const nativeClick = vi.fn(() => input.focus());
    harness.container.addEventListener("click", nativeClick);

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);
    const unrelatedClick = new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      clientX: 10,
      clientY: 20,
    });
    document.body.dispatchEvent(unrelatedClick);
    const click = new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      clientX: 250,
      clientY: 20,
    });
    harness.pill.dispatchEvent(click);

    expect(unrelatedClick.defaultPrevented).toBe(false);
    expect(click.defaultPrevented).toBe(true);
    expect(nativeClick).not.toHaveBeenCalled();
    expect(document.activeElement).not.toBe(input);
    await waitForDragFinish();
    expect(harness.editor.getContent()).toBe("---\nflow: [beta, alpha]\n---\n");
    expect(noticeSpy).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("reconciles a stale native multiselect and permits a second same-property drag", async () => {
    installRafHarness();
    const harness = createHarness();
    harness.leaf.view.setViewData = vi.fn((nextContent: string) => {
      harness.editor.setContent(nextContent);
    });
    const metadataContainer = harness.leaf.containerEl.querySelector<HTMLElement>(
      ".metadata-container",
    );
    const synchronize = vi.fn(() => {
      window.setTimeout(() => {
        rerenderHostListProperties(harness.leaf.containerEl, harness.editor.getContent());
      }, 0);
    });
    Object.assign(harness.leaf.view, { getFile: () => harness.file });
    Object.assign(harness.leaf.view, {
      metadataEditor: {
        containerEl: metadataContainer,
        owner: harness.leaf.view,
        synchronize,
      },
    });
    vi.mocked(parseYaml).mockImplementation((body: string) =>
      body.includes("[beta, alpha]")
        ? { flow: ["beta", "alpha"] }
        : { flow: ["alpha", "beta"] },
    );

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);

    await waitForDragFinish();
    expect(harness.editor.getContent()).toBe("---\nflow: [beta, alpha]\n---\n");
    expect(
      Array.from(
        harness.leaf.containerEl.querySelectorAll<HTMLElement>(".multi-select-pill"),
      ).map((pill) => pill.textContent),
    ).toEqual(["beta", "alpha"]);
    expect(synchronize).toHaveBeenCalledTimes(1);

    const nextSource = harness.leaf.containerEl.querySelector<HTMLElement>(
      ".multi-select-pill",
    );
    expect(nextSource).not.toBeNull();
    dispatchPointer(nextSource!, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);

    await waitForDragFinish();
    expect(harness.editor.getContent()).toBe("---\nflow: [alpha, beta]\n---\n");
    expect(
      Array.from(
        harness.leaf.containerEl.querySelectorAll<HTMLElement>(".multi-select-pill"),
      ).map((pill) => pill.textContent),
    ).toEqual(["alpha", "beta"]);
    expect(harness.editor.transaction).toHaveBeenCalledTimes(2);
    expect(synchronize).toHaveBeenCalledTimes(2);
    expect(noticeSpy).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("rejects a planned-looking Properties UI when the editor diverges during refresh", async () => {
    installRafHarness();
    const harness = createHarness();
    const committedContent = "---\nflow: [beta, alpha]\n---\n";
    harness.leaf.view.setViewData = vi.fn((nextContent: string) => {
      harness.editor.setContent(nextContent);
    });
    const metadataContainer = harness.leaf.containerEl.querySelector<HTMLElement>(
      ".metadata-container",
    );
    const synchronize = vi.fn(() => {
      window.setTimeout(() => {
        rerenderHostListProperties(harness.leaf.containerEl, committedContent);
        harness.editor.setContent("---\nflow: [external]\n---\n");
      }, 0);
    });
    Object.assign(harness.leaf.view, {
      getFile: () => harness.file,
      metadataEditor: {
        containerEl: metadataContainer,
        owner: harness.leaf.view,
        synchronize,
      },
    });
    vi.mocked(parseYaml).mockReturnValue({ flow: ["beta", "alpha"] });

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);

    await waitForDragFinish();
    expect(harness.editor.getContent()).toBe("---\nflow: [external]\n---\n");
    expect(
      Array.from(
        harness.leaf.containerEl.querySelectorAll<HTMLElement>(".multi-select-pill"),
      ).map((pill) => pill.textContent),
    ).toEqual(["beta", "alpha"]);
    expect(noticeSpy).toHaveBeenCalledWith(
      "Property Order: the editor returned an unexpected result. Check the note in Source mode before continuing.",
    );
    expect(noticeSpy).not.toHaveBeenCalledWith(
      "Property Order: values were written, but Properties did not refresh.",
    );
    expect(harness.editor.transaction).toHaveBeenCalledTimes(1);
    expect(harness.leaf.view.requestSave).toHaveBeenCalledTimes(1);
    harness.cleanup();
  });

  it("reports when committed content cannot be reflected in the Properties UI", async () => {
    installRafHarness();
    const harness = createHarness();
    harness.leaf.view.setViewData = vi.fn();

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);

    await waitForDragFinish();
    expect(noticeSpy).toHaveBeenCalledWith(
      "Property Order: values were written, but Properties did not refresh.",
    );
    const noticeElement = noticeElements.at(-1);
    const refreshButton = noticeElement?.querySelector<HTMLButtonElement>(
      ".property-order-notice-action",
    );
    expect(refreshButton?.textContent).toBe("Refresh Properties");
    expect(harness.editor.getContent()).toBe("---\nflow: [beta, alpha]\n---\n");
    expect(harness.leaf.view.setViewData).toHaveBeenCalledWith(
      "---\nflow: [beta, alpha]\n---\n",
      false,
    );
    expect(harness.leaf.view.requestSave).toHaveBeenCalledTimes(1);

    refreshButton?.click();
    await vi.waitFor(() =>
      expect(noticeElement?.textContent).toBe(
        "Property Order: the Properties panel still could not refresh. Reopen the note before moving more values.",
      ),
    );
    expect(harness.leaf.view.setViewData).toHaveBeenCalledTimes(2);
    refreshButton?.click();
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    expect(harness.leaf.view.setViewData).toHaveBeenCalledTimes(2);
    expect(harness.editor.transaction).toHaveBeenCalledTimes(1);
    expect(harness.leaf.view.requestSave).toHaveBeenCalledTimes(1);
    harness.cleanup();
  });

  it("refreshes the current redo state from a recovery created after immediate undo", async () => {
    installRafHarness();
    const harness = createHarness();
    const originalContent = "---\nflow: [alpha, beta]\n---\n";
    const committedContent = "---\nflow: [beta, alpha]\n---\n";
    let reloadCount = 0;
    harness.leaf.view.setViewData = vi.fn((nextContent: string) => {
      reloadCount += 1;

      if (reloadCount === 1) {
        harness.container.replaceChildren();
        window.setTimeout(() => harness.editor.setContent(originalContent), 0);
        return;
      }

      harness.editor.setContent(nextContent);
      rerenderHostListProperties(harness.leaf.containerEl, nextContent);
    });

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);

    await waitForDragFinish();
    expect(harness.editor.getContent()).toBe(originalContent);
    expect(noticeSpy).toHaveBeenCalledWith(
      "Property Order: values were written, but Properties did not refresh.",
    );
    const noticeElement = noticeElements.at(-1);
    const refreshButton = noticeElement?.querySelector<HTMLButtonElement>(
      ".property-order-notice-action",
    );
    expect(refreshButton).not.toBeNull();

    harness.editor.setContent(committedContent);
    refreshButton?.click();

    await vi.waitFor(() =>
      expect(noticeSpy).toHaveBeenLastCalledWith("Property Order: Properties refreshed."),
    );
    expect(harness.editor.getContent()).toBe(committedContent);
    expect(
      Array.from(
        harness.leaf.containerEl.querySelectorAll<HTMLElement>(".multi-select-pill"),
      ).map((pill) => pill.textContent),
    ).toEqual(["beta", "alpha"]);
    expect(harness.leaf.view.setViewData).toHaveBeenCalledTimes(2);
    expect(harness.editor.transaction).toHaveBeenCalledTimes(1);
    expect(harness.leaf.view.requestSave).toHaveBeenCalledTimes(1);
    expect(noticeSpy).not.toHaveBeenCalledWith(
      "Property Order: the editor returned an unexpected result. Check the note in Source mode before continuing.",
    );
    harness.cleanup();
  });

  it("keeps Properties refresh actions independent across panes", async () => {
    const harness = createHarness();
    const secondPane = document.createElement("div");
    secondPane.className = "workspace-leaf";
    document.body.appendChild(secondPane);
    const recoveryNotices = (
      harness.controller as unknown as {
        reconciliation: { notices: { show(context: {
          committedContent: string;
          document: Document;
          editor: Editor;
          file: TFile;
          generation: number;
          paneContainer: HTMLElement;
          previousContent: string;
          propertyKeys: readonly string[];
          view: MarkdownView;
        }): void; } };
      }
    ).reconciliation.notices;
    const showRecovery = recoveryNotices.show.bind(recoveryNotices);
    const context = {
      committedContent: harness.editor.getContent(),
      document,
      editor: harness.editor.instance,
      file: harness.file,
      originalPath: harness.file.path,
      generation: 1,
      previousContent: harness.editor.getContent(),
      propertyKeys: ["flow"],
      view: harness.leaf.view,
    };

    showRecovery({ ...context, paneContainer: harness.leaf.containerEl });
    const firstNotice = noticeElements.at(-1);
    const firstButton = firstNotice?.querySelector<HTMLButtonElement>(
      ".property-order-notice-action",
    );
    showRecovery({ ...context, paneContainer: secondPane });
    const secondNotice = noticeElements.at(-1);
    const secondButton = secondNotice?.querySelector<HTMLButtonElement>(
      ".property-order-notice-action",
    );

    firstButton?.click();
    await vi.waitFor(() =>
      expect(noticeSpy).toHaveBeenCalledWith("Property Order: Properties refreshed."),
    );
    expect(secondNotice?.textContent).toContain(
      "Property Order: values were written, but Properties did not refresh.",
    );
    expect(secondButton?.disabled).toBe(false);
    harness.cleanup();
  });

  it("prunes only recovery actions whose pane disconnected on layout change", async () => {
    const harness = createHarness();
    const disconnectedPane = document.createElement("div");
    disconnectedPane.className = "workspace-leaf";
    document.body.appendChild(disconnectedPane);
    const recoveryNotices = (
      harness.controller as unknown as {
        reconciliation: { notices: { show(context: {
          committedContent: string;
          document: Document;
          editor: Editor;
          file: TFile;
          generation: number;
          paneContainer: HTMLElement;
          previousContent: string;
          propertyKeys: readonly string[];
          view: MarkdownView;
        }): void; } };
      }
    ).reconciliation.notices;
    const showRecovery = recoveryNotices.show.bind(recoveryNotices);
    const context = {
      committedContent: harness.editor.getContent(),
      document,
      editor: harness.editor.instance,
      file: harness.file,
      originalPath: harness.file.path,
      generation: 1,
      previousContent: harness.editor.getContent(),
      propertyKeys: ["flow"],
      view: harness.leaf.view,
    };

    showRecovery({ ...context, paneContainer: harness.leaf.containerEl });
    const connectedButton = noticeElements
      .at(-1)
      ?.querySelector<HTMLButtonElement>(".property-order-notice-action");
    showRecovery({ ...context, paneContainer: disconnectedPane });
    const disconnectedButton = noticeElements
      .at(-1)
      ?.querySelector<HTMLButtonElement>(".property-order-notice-action");

    disconnectedPane.remove();
    harness.layoutChange();
    disconnectedButton?.click();
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    expect(harness.leaf.view.setViewData).not.toHaveBeenCalled();

    connectedButton?.click();
    await vi.waitFor(() =>
      expect(noticeSpy).toHaveBeenCalledWith("Property Order: Properties refreshed."),
    );
    harness.cleanup();
  });

  it("invalidates the Properties refresh action when the controller unloads", async () => {
    installRafHarness();
    const harness = createHarness();
    harness.leaf.view.setViewData = vi.fn();

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);

    await waitForDragFinish();
    const refreshButton = noticeElements
      .at(-1)
      ?.querySelector<HTMLButtonElement>(".property-order-notice-action");
    expect(refreshButton).not.toBeNull();
    expect(harness.leaf.view.setViewData).toHaveBeenCalledTimes(1);

    harness.cleanup();
    refreshButton?.click();
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    expect(harness.leaf.view.setViewData).toHaveBeenCalledTimes(1);
  });

  it("refuses a Properties refresh action after editor content changes", async () => {
    installRafHarness();
    const harness = createHarness();
    harness.leaf.view.setViewData = vi.fn();

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);

    await waitForDragFinish();
    const noticeElement = noticeElements.at(-1);
    const refreshButton = noticeElement?.querySelector<HTMLButtonElement>(
      ".property-order-notice-action",
    );
    harness.editor.setContent("---\nflow: [external]\n---\n");
    refreshButton?.click();

    await vi.waitFor(() =>
      expect(noticeElement?.textContent).toBe(
        "Property Order: the editor returned an unexpected result. Check the note in Source mode before continuing.",
      ),
    );
    expect(harness.leaf.view.setViewData).toHaveBeenCalledTimes(1);
    expect(harness.editor.transaction).toHaveBeenCalledTimes(1);
    expect(harness.leaf.view.requestSave).toHaveBeenCalledTimes(1);
    harness.cleanup();
  });

  it("does not reload hidden editor content over a newer visible note on refresh retry", async () => {
    installRafHarness();
    const harness = createHarness();
    harness.leaf.view.setViewData = vi.fn();
    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);
    await waitForDragFinish();
    const retry = noticeElements.at(-1)?.querySelector<HTMLButtonElement>(".property-order-notice-action");
    expect(retry).toBeTruthy();
    const visible = harness.editor.getContent() + "\nNew reading view paragraph";
    harness.leaf.view.getViewData = () => visible;
    const callsBeforeRetry = vi.mocked(harness.leaf.view.setViewData).mock.calls.length;
    retry?.click();
    await vi.waitFor(() => expect(noticeElements.at(-1)?.textContent).toBe(
      "Property Order: the editor returned an unexpected result. Check the note in Source mode before continuing.",
    ));
    expect(harness.leaf.view.setViewData).toHaveBeenCalledTimes(callsBeforeRetry);
    expect(harness.editor.transaction).toHaveBeenCalledOnce();
    harness.cleanup();
  });

  it("lets the user retry a stale Properties refresh without another write", async () => {
    installRafHarness();
    const harness = createHarness();
    let reloadCount = 0;
    harness.leaf.view.setViewData = vi.fn((nextContent: string) => {
      harness.editor.setContent(nextContent);
      reloadCount += 1;

      if (reloadCount === 2) {
        rerenderHostListProperties(harness.leaf.containerEl, nextContent);
      }
    });

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);

    await waitForDragFinish();
    const refreshButton = noticeElements
      .at(-1)
      ?.querySelector<HTMLButtonElement>(".property-order-notice-action");
    expect(refreshButton).not.toBeNull();
    refreshButton?.click();

    await vi.waitFor(() =>
      expect(noticeSpy).toHaveBeenLastCalledWith(
        "Property Order: Properties refreshed.",
      ),
    );
    expect(
      Array.from(
        harness.leaf.containerEl.querySelectorAll<HTMLElement>(".multi-select-pill"),
      ).map((pill) => pill.textContent),
    ).toEqual(["beta", "alpha"]);
    expect(harness.leaf.view.setViewData).toHaveBeenCalledTimes(2);
    expect(harness.editor.transaction).toHaveBeenCalledTimes(1);
    expect(harness.leaf.view.requestSave).toHaveBeenCalledTimes(1);
    harness.cleanup();
  });

  it("detects editor divergence caused by post-commit Properties reconciliation", async () => {
    installRafHarness();
    const harness = createHarness();
    harness.leaf.view.setViewData = vi.fn(() => {
      harness.editor.setContent("---\nflow: [external]\n---\n");
    });

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);

    await vi.waitFor(() => expect(noticeSpy).toHaveBeenCalledTimes(1));
    expect(noticeSpy).toHaveBeenCalledWith(
      "Property Order: the editor returned an unexpected result. Check the note in Source mode before continuing.",
    );
    expect(harness.editor.getContent()).toBe("---\nflow: [external]\n---\n");
    harness.cleanup();
  });

  it("reports a persistence failure without mislabeling the committed editor content", async () => {
    installRafHarness();
    const harness = createHarness();
    const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    harness.leaf.view.requestSave = vi.fn(() => {
      throw new Error("save scheduling rejected");
    });

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);

    await vi.waitFor(() => expect(noticeSpy).toHaveBeenCalledTimes(1));
    expect(noticeSpy).toHaveBeenCalledWith(
      "Property Order: values changed in the editor, but saving could not be scheduled. Save the note manually before continuing.",
    );
    expect(harness.editor.getContent()).toBe("---\nflow: [beta, alpha]\n---\n");
    expect(harness.leaf.view.setViewData).toHaveBeenCalledWith(
      "---\nflow: [beta, alpha]\n---\n",
      false,
    );
    expect(harness.editor.focus).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(harness.editor.editorSurface);
    expect(warning).toHaveBeenCalledOnce();
    warning.mockRestore();
    harness.cleanup();
  });

  it("commits an empty-list move without manually mixing the pill with its placeholder", async () => {
    const raf = installRafHarness();
    const harness = createHarness();
    harness.frontmatter.empty = [];
    harness.editor.setContent("---\nflow: [alpha, beta]\nempty: []\n---\n");
    const target = addEmptyListProperty(harness, "empty");

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 400);
    raf.flush();
    dispatchPointer(document, "pointerup", 400);

    await waitForDragFinish();
    expect(harness.editor.transaction).toHaveBeenCalledTimes(1);
    expect(harness.editor.getContent()).toBe(
      "---\nflow: [beta]\nempty: [alpha]\n---\n",
    );
    expect(harness.container.contains(harness.pill)).toBe(true);
    expect(target.container.contains(harness.pill)).toBe(false);
    expect(target.placeholder.isConnected).toBe(false);
    expect(target.property.querySelector(".multi-select-pill")?.textContent).toBe("alpha");
    expect(noticeSpy).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("accepts an emptied preserved block list rendered as a native mismatch row", async () => {
    const raf = installRafHarness();
    const harness = createHarness();
    harness.frontmatter.flow = ["alpha"];
    harness.frontmatter.target = ["existing"];
    harness.editor.setContent(
      ["---", "flow:", "  - alpha", "target: [existing]", "---", ""].join("\n"),
    );
    harness.container.querySelectorAll<HTMLElement>(".multi-select-pill")[1]?.remove();
    addScalarBackedListProperty(harness, "target", "existing");
    const sourceProperty = harness.container.closest<HTMLElement>(".metadata-property");
    harness.leaf.view.setViewData = vi.fn((nextContent: string) => {
      harness.editor.setContent(nextContent);
      rerenderHostListProperties(harness.leaf.containerEl, nextContent);

      if (sourceProperty != null) {
        renderEmptyListTypeMismatchProperty(sourceProperty);
      }
    });

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 550);
    raf.flush();
    dispatchPointer(document, "pointerup", 550);

    await waitForDragFinish();
    expect(harness.editor.transaction).toHaveBeenCalledTimes(1);
    expect(harness.editor.getContent()).toBe(
      ["---", "flow:", "target: [existing, alpha]", "---", ""].join("\n"),
    );
    expect(
      sourceProperty?.querySelector<HTMLInputElement>(".metadata-property-value input")?.value,
    ).toBe("");
    expect(sourceProperty?.querySelector(".metadata-property-warning-icon")).not.toBeNull();
    expect(noticeSpy).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("coerces scalar storage when Obsidian renders the target as a list property", async () => {
    const raf = installRafHarness();
    const harness = createHarness();
    harness.frontmatter.target = "existing";
    harness.editor.setContent("---\nflow: [alpha, beta]\ntarget: existing\n---\n");
    const target = addScalarBackedListProperty(harness, "target", "existing");

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 550);
    raf.flush();
    dispatchPointer(document, "pointerup", 550);

    await waitForDragFinish();
    expect(harness.editor.transaction).toHaveBeenCalledTimes(1);
    expect(harness.editor.getContent()).toBe(
      "---\nflow: [beta]\ntarget: [existing, alpha]\n---\n",
    );
    expect(target.container.contains(harness.pill)).toBe(false);
    expect(target.container.contains(target.pill)).toBe(true);
    expect(noticeSpy).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("uses Obsidian's real list-type mismatch row as a scalar target", async () => {
    const raf = installRafHarness();
    const harness = createHarness();
    harness.frontmatter.target = 123;
    harness.editor.setContent("---\nflow: [alpha, beta]\ntarget: 123\n---\n");
    addListTypeMismatchProperty(harness, "target", "123");

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 400);
    raf.flush();
    dispatchPointer(document, "pointerup", 400);

    await waitForDragFinish();
    expect(harness.editor.transaction).toHaveBeenCalledTimes(1);
    expect(harness.editor.getContent()).toBe(
      '---\nflow: [beta]\ntarget: ["123", alpha]\n---\n',
    );
    expect(noticeSpy).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("refuses a scalar mismatch target whose visible value is stale", async () => {
    const raf = installRafHarness();
    const harness = createHarness();
    harness.frontmatter.target = 123;
    harness.editor.setContent("---\nflow: [alpha, beta]\ntarget: 123\n---\n");
    addListTypeMismatchProperty(harness, "target", "124");

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 400);
    raf.flush();
    dispatchPointer(document, "pointerup", 400);

    await vi.waitFor(() => expect(noticeSpy).toHaveBeenCalledTimes(1));
    expect(noticeSpy).toHaveBeenCalledWith(
      "Property Order: the Properties panel no longer matches the note. Reopen the note before moving more values.",
    );
    expect(harness.editor.transaction).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("normalizes a mixed list collapsed into Obsidian's mismatch field when receiving a value", async () => {
    const raf = installRafHarness();
    const harness = createHarness();
    harness.frontmatter.target = [true, "gamma"];
    harness.editor.setContent("---\nflow: [alpha, beta]\ntarget: [TRUE, gamma]\n---\n");
    addUnknownListTypeMismatchProperty(harness, "target", '[true, "gamma"]');

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 400);
    raf.flush();
    dispatchPointer(document, "pointerup", 400);

    await waitForDragFinish();
    expect(harness.editor.transaction).toHaveBeenCalledTimes(1);
    expect(harness.editor.getContent()).toBe(
      '---\nflow: [beta]\ntarget: ["TRUE", gamma, alpha]\n---\n',
    );
    expect(noticeSpy).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("refuses a mixed mismatch target whose visible sequence is stale", async () => {
    const raf = installRafHarness();
    const harness = createHarness();
    harness.frontmatter.target = [true, "gamma"];
    harness.editor.setContent("---\nflow: [alpha, beta]\ntarget: [TRUE, gamma]\n---\n");
    addUnknownListTypeMismatchProperty(harness, "target", '[false, "gamma"]');

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 400);
    raf.flush();
    dispatchPointer(document, "pointerup", 400);

    await vi.waitFor(() => expect(noticeSpy).toHaveBeenCalledTimes(1));
    expect(noticeSpy).toHaveBeenCalledWith(
      "Property Order: the Properties panel no longer matches the note. Reopen the note before moving more values.",
    );
    expect(harness.editor.transaction).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("refuses a mixed mismatch target without a readable native value", async () => {
    const raf = installRafHarness();
    const harness = createHarness();
    harness.frontmatter.target = [true, "gamma"];
    harness.editor.setContent("---\nflow: [alpha, beta]\ntarget: [TRUE, gamma]\n---\n");
    const target = addListTypeMismatchProperty(harness, "target", "TRUE, gamma");
    target.value.querySelector("input")?.remove();

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 400);
    raf.flush();
    dispatchPointer(document, "pointerup", 400);

    await vi.waitFor(() => expect(noticeSpy).toHaveBeenCalledTimes(1));
    expect(noticeSpy).toHaveBeenCalledWith(
      "Property Order: the Properties panel no longer matches the note. Reopen the note before moving more values.",
    );
    expect(harness.editor.transaction).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("refuses an ambiguous comma-separated mixed mismatch target", async () => {
    const raf = installRafHarness();
    const harness = createHarness();
    harness.frontmatter.target = ["alpha, beta", true];
    harness.editor.setContent(
      '---\nflow: [alpha, beta]\ntarget: ["alpha, beta", TRUE]\n---\n',
    );
    addListTypeMismatchProperty(harness, "target", "alpha, beta, TRUE");

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 400);
    raf.flush();
    dispatchPointer(document, "pointerup", 400);

    await vi.waitFor(() => expect(noticeSpy).toHaveBeenCalledTimes(1));
    expect(noticeSpy).toHaveBeenCalledWith(
      "Property Order: the Properties panel no longer matches the note. Reopen the note before moving more values.",
    );
    expect(harness.editor.transaction).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("normalizes every text-list value during a same-property reorder", async () => {
    installRafHarness();
    const harness = createHarness();
    const secondPill = harness.container.querySelectorAll<HTMLElement>(".multi-select-pill")[1];
    harness.frontmatter.flow = ["alpha", 123];
    harness.editor.setContent("---\nflow: [alpha, 123]\n---\n");
    if (secondPill != null) {
      secondPill.textContent = "123";
    }

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);

    await waitForDragFinish();
    expect(harness.editor.transaction).toHaveBeenCalledTimes(1);
    expect(harness.editor.getContent()).toBe('---\nflow: ["123", alpha]\n---\n');
    expect(noticeSpy).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("moves a scalar-backed list source out through Obsidian's list editor", async () => {
    const raf = installRafHarness();
    const harness = createHarness();
    harness.container.querySelectorAll<HTMLElement>(".multi-select-pill")[1]?.remove();
    harness.pill.textContent = "123";
    harness.frontmatter.flow = 123;
    harness.frontmatter.target = ["beta"];
    harness.editor.setContent("---\nflow: 123\ntarget: [beta]\n---\n");
    const target = addScalarBackedListProperty(harness, "target", "beta");

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 550);
    raf.flush();
    dispatchPointer(document, "pointerup", 550);

    await waitForDragFinish();
    expect(harness.editor.transaction).toHaveBeenCalledTimes(1);
    expect(harness.editor.getContent()).toBe(
      '---\nflow: []\ntarget: [beta, "123"]\n---\n',
    );
    expect(target.container.contains(harness.pill)).toBe(false);
    expect(noticeSpy).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("does not overwrite a scalar source that gains a continuation during dragging", async () => {
    const raf = installRafHarness();
    const harness = createHarness();
    harness.container.querySelectorAll<HTMLElement>(".multi-select-pill")[1]?.remove();
    harness.frontmatter.flow = "alpha";
    harness.frontmatter.target = ["beta"];
    harness.editor.setContent("---\nflow: alpha\ntarget: [beta]\n---\n");
    addScalarBackedListProperty(harness, "target", "beta");

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 550);
    raf.flush();
    const changedContent = "---\nflow: alpha\n  continuation\ntarget: [beta]\n---\n";
    harness.editor.setContent(changedContent);
    harness.editorChange();
    dispatchPointer(document, "pointerup", 550);

    await waitForDragFinish();
    expect(harness.editor.transaction).not.toHaveBeenCalled();
    expect(harness.leaf.view.requestSave).not.toHaveBeenCalled();
    expect(harness.editor.getContent()).toBe(changedContent);
    harness.cleanup();
  });

  it("does not overwrite a scalar target that gains a continuation during dragging", async () => {
    const raf = installRafHarness();
    const harness = createHarness();
    harness.frontmatter.target = "gamma";
    harness.editor.setContent("---\nflow: [alpha, beta]\ntarget: gamma\n---\n");
    addScalarBackedListProperty(harness, "target", "gamma");

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 550);
    raf.flush();
    const changedContent = "---\nflow: [alpha, beta]\ntarget: gamma\n  continuation\n---\n";
    harness.editor.setContent(changedContent);
    harness.editorChange();
    dispatchPointer(document, "pointerup", 550);

    await waitForDragFinish();
    expect(harness.editor.transaction).not.toHaveBeenCalled();
    expect(harness.leaf.view.requestSave).not.toHaveBeenCalled();
    expect(harness.editor.getContent()).toBe(changedContent);
    harness.cleanup();
  });

  it("moves the sole scalar out of Obsidian's real list-type mismatch row", async () => {
    const raf = installRafHarness();
    const harness = createHarness();
    harness.frontmatter.flow = ["alpha", "beta"];
    harness.frontmatter.source = 123;
    harness.editor.setContent("---\nflow: [alpha, beta]\nsource: 123\n---\n");
    const source = addListTypeMismatchProperty(harness, "source", "123");

    dispatchPointer(source.value, "pointerdown", 400);
    dispatchPointer(document, "pointermove", 10);
    raf.flush();
    dispatchPointer(document, "pointerup", 10);

    await waitForDragFinish();
    expect(harness.editor.transaction).toHaveBeenCalledTimes(1);
    expect(harness.editor.getContent()).toBe(
      '---\nflow: ["123", alpha, beta]\nsource: []\n---\n',
    );
    expect(noticeSpy).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("refuses a mismatch source whose visible scalar no longer matches YAML", () => {
    installRafHarness();
    const harness = createHarness();
    harness.frontmatter.source = 123;
    harness.editor.setContent("---\nflow: [alpha, beta]\nsource: 123\n---\n");
    const source = addListTypeMismatchProperty(harness, "source", "124");

    dispatchPointer(source.value, "pointerdown", 400);
    dispatchPointer(document, "pointermove", 10);

    expect(harness.editor.transaction).not.toHaveBeenCalled();
    expect(noticeSpy).toHaveBeenCalledWith(
      "Property Order: the Properties panel no longer matches the note. Reopen the note before moving more values.",
    );
    expect(document.querySelector(".property-order-drag-preview")).toBeNull();
    harness.cleanup();
  });

  it("keeps a mismatch input editable when the pointer does not move", () => {
    installRafHarness();
    const harness = createHarness();
    harness.frontmatter.source = 123;
    harness.editor.setContent("---\nflow: [alpha, beta]\nsource: 123\n---\n");
    const source = addListTypeMismatchProperty(harness, "source", "123");

    dispatchPointer(source.input, "pointerdown", 400);
    dispatchPointer(source.input, "pointerup", 400);

    expect(harness.editor.transaction).not.toHaveBeenCalled();
    expect(document.querySelector(".property-order-drag-preview")).toBeNull();
    expect(noticeSpy).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("moves a scalar mismatch value when its full-width input is dragged", async () => {
    const raf = installRafHarness();
    const harness = createHarness();
    harness.frontmatter.flow = ["alpha", "beta"];
    harness.frontmatter.source = 123;
    harness.editor.setContent("---\nflow: [alpha, beta]\nsource: 123\n---\n");
    const source = addListTypeMismatchProperty(harness, "source", "123");

    dispatchPointer(source.input, "pointerdown", 400);
    dispatchPointer(document, "pointermove", 10);
    raf.flush();
    dispatchPointer(document, "pointerup", 10);

    await waitForDragFinish();
    expect(harness.editor.transaction).toHaveBeenCalledTimes(1);
    expect(harness.editor.getContent()).toBe(
      '---\nflow: ["123", alpha, beta]\nsource: []\n---\n',
    );
    expect(noticeSpy).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("accepts Obsidian's canonical number display while retaining the original YAML token", async () => {
    const raf = installRafHarness();
    const harness = createHarness();
    harness.frontmatter.flow = ["alpha", "beta"];
    harness.frontmatter.source = 255;
    harness.editor.setContent("---\nflow: [alpha, beta]\nsource: 0xFF\n---\n");
    const source = addListTypeMismatchProperty(harness, "source", "255");

    dispatchPointer(source.input, "pointerdown", 400);
    dispatchPointer(document, "pointermove", 10);
    raf.flush();
    dispatchPointer(document, "pointerup", 10);

    await waitForDragFinish();
    expect(harness.editor.transaction).toHaveBeenCalledTimes(1);
    expect(harness.editor.getContent()).toBe(
      '---\nflow: ["0xFF", alpha, beta]\nsource: []\n---\n',
    );
    expect(noticeSpy).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("refuses to guess an item from a mixed list rendered as one mismatch field", () => {
    installRafHarness();
    const harness = createHarness();
    harness.frontmatter.source = ["alpha", 123];
    harness.editor.setContent("---\nflow: [alpha, beta]\nsource: [alpha, 123]\n---\n");
    const source = addUnknownListTypeMismatchProperty(harness, "source", '["alpha", 123]');

    dispatchPointer(source.value, "pointerdown", 400);
    dispatchPointer(document, "pointermove", 10);
    dispatchPointer(document, "pointerup", 10);

    expect(harness.editor.transaction).not.toHaveBeenCalled();
    expect(harness.editor.getContent()).toBe(
      "---\nflow: [alpha, beta]\nsource: [alpha, 123]\n---\n",
    );
    expect(document.querySelector(".property-order-drag-preview")).toBeNull();
    harness.cleanup();
  });

  it("marks a non-list target and explains the rejected drop once", () => {
    const raf = installRafHarness();
    const harness = createHarness();
    harness.frontmatter.status = "open";
    const scalarProperty = addScalarProperty(harness, "status");

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 400);
    raf.flush();

    expect(scalarProperty.classList.contains("property-order-invalid-drop-target")).toBe(true);
    expect(document.body.classList.contains("property-order-drag-cursor-invalid")).toBe(true);
    expect(document.querySelector(".property-order-drop-indicator.is-visible")).toBeNull();
    expect(noticeSpy).not.toHaveBeenCalled();

    dispatchPointer(document, "pointerup", 400);

    expect(noticeSpy).toHaveBeenCalledTimes(1);
    expect(noticeSpy).toHaveBeenCalledWith(
      "Property Order: can't move the value to “status”: the target is not a list property.",
    );
    expect(harness.editor.transaction).not.toHaveBeenCalled();
    expect(scalarProperty.classList.contains("property-order-invalid-drop-target")).toBe(false);
    expect(document.body.classList.contains("property-order-drag-cursor-invalid")).toBe(false);
    harness.cleanup();
  });

  it("treats a bare null property as a non-list rejection target", () => {
    const raf = installRafHarness();
    const harness = createHarness();
    harness.frontmatter.empty = null;
    const scalarProperty = addScalarProperty(harness, "empty");

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 400);
    raf.flush();
    dispatchPointer(document, "pointerup", 400);

    expect(noticeSpy).toHaveBeenCalledTimes(1);
    expect(noticeSpy).toHaveBeenCalledWith(
      "Property Order: can't move the value to “empty”: the target is not a list property.",
    );
    expect(harness.editor.transaction).not.toHaveBeenCalled();
    expect(scalarProperty.classList.contains("property-order-invalid-drop-target")).toBe(false);
    harness.cleanup();
  });

  it("does not show a notice after leaving a non-list target before release", () => {
    const raf = installRafHarness();
    const harness = createHarness();
    harness.frontmatter.status = "open";
    const scalarProperty = addScalarProperty(harness, "status");

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 400);
    raf.flush();
    dispatchPointer(document, "pointermove", 10);
    raf.flush();

    expect(scalarProperty.classList.contains("property-order-invalid-drop-target")).toBe(false);
    dispatchPointer(document, "pointerup", 10);
    expect(noticeSpy).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("does not treat a non-list property as a target when cross-property drag is disabled", () => {
    const raf = installRafHarness();
    const harness = createHarness();
    harness.settings.enableCrossPropertyDrag = false;
    harness.frontmatter.status = "open";
    const scalarProperty = addScalarProperty(harness, "status");

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 400);
    raf.flush();
    dispatchPointer(document, "pointerup", 400);

    expect(scalarProperty.classList.contains("property-order-invalid-drop-target")).toBe(false);
    expect(noticeSpy).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("lets release coordinates override a pending move target", () => {
    const raf = installRafHarness();
    const harness = createHarness();

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    raf.flush();
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 10);

    expect(harness.editor.transaction).not.toHaveBeenCalled();
    expect(document.querySelector(".property-order-drag-preview")).toBeNull();
    harness.cleanup();
  });

  it("does not start a write for Properties DOM that cannot be mapped to a leaf", () => {
    installRafHarness();
    const harness = createHarness();
    const metadata = harness.container.closest<HTMLElement>(".metadata-container");
    metadata?.remove();
    document.body.appendChild(metadata as HTMLElement);

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    dispatchPointer(document, "pointerup", 250);

    expect(harness.editor.transaction).not.toHaveBeenCalled();
    expect(document.querySelector(".property-order-drag-preview")).toBeNull();
    harness.cleanup();
  });

  it("does not write after the controller is disposed", async () => {
    installRafHarness();
    const harness = createHarness();

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    harness.cleanup();
    dispatchPointer(document, "pointerup", 250);

    await Promise.resolve();
    expect(harness.editor.transaction).not.toHaveBeenCalled();
    expect(document.querySelector(".property-order-drag-preview")).toBeNull();
  });

  it("does not write when the source pill detaches before release", async () => {
    installRafHarness();
    const harness = createHarness();

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    harness.pill.remove();
    dispatchPointer(document, "pointerup", 250);

    await vi.waitFor(() => {
      expect(document.querySelector(".property-order-drag-preview")).toBeNull();
    });
    expect(harness.editor.transaction).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("reorders the YAML row even when the body repeats it after a mixed-line-ending delimiter", async () => {
    const harness = createHarness();
    try {
      const source = "---\r\nintro: ok\r\nreal: y\nflow: [alpha, beta]\n---\nParagraph\r\nflow: [alpha, beta]\r\n---\r\nOutro";
      harness.editor.setContent(source);
      const draft = harness.controller.prepareKeyboardReorder(harness.leaf.containerEl);
      expect(draft?.properties).toEqual([{ key: "flow", values: ["alpha", "beta"], canSource: true }]);
      expect(await draft?.submit({ action: "down", sourceProperty: "flow", sourceIndex: 0 })).toBe(true);
      expect(harness.editor.transaction).toHaveBeenCalledOnce();
      expect(harness.editor.getContent()).toBe(source.replace("real: y\nflow: [alpha, beta]", "real: y\nflow: [beta, alpha]"));
    } finally {
      harness.cleanup();
    }
  });

  it("reads one Markdown snapshot when preparing a keyboard draft with many visible rows", () => {
    const harness = createHarness();
    const row = harness.container.closest<HTMLElement>(".metadata-property")!;
    const yaml = ["flow: [alpha, beta]"];
    for (let n = 1; n < 80; n++) {
      const copy = row.cloneNode(true) as HTMLElement;
      copy.dataset.propertyKey = "row" + n;
      row.after(copy);
      yaml.push("row" + n + ": [alpha, beta]");
    }
    harness.editor.setContent(["---", ...yaml, "---", "body"].join("\n"));
    const reads = vi.spyOn(frontmatterBounds, "extractFrontmatterBounds");
    try {
      const draft = harness.controller.prepareKeyboardReorder(harness.leaf.containerEl);
      expect(draft?.properties).toHaveLength(80);
      expect(reads).toHaveBeenCalledTimes(1);
    } finally {
      reads.mockRestore();
      harness.cleanup();
    }
  });

  it("does not start a keyboard reorder from a hidden editor with a stale note body", () => {
    const harness = createHarness();
    harness.leaf.view.getViewData = () => harness.editor.getContent() + "\nNew unsaved paragraph";
    expect(harness.controller.prepareKeyboardReorder(harness.leaf.containerEl)).toBeNull();
    expect(harness.editor.transaction).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it.each(["before this transaction", "while this transaction settles", "host propagation"] as const)(
    "checks a second pane for the same note %s", async (stage) => {
      const harness = createHarness();
      const original = harness.editor.getContent();
      const newer = original + "\nAnother pane's edit";
      let peerContent = stage === "before this transaction" ? newer : original;
      const peer = {
        view: Object.assign(new MarkdownView({} as never), { file: harness.file, getViewData: () => peerContent }),
      } as unknown as WorkspaceLeaf;
      const workspace = harness.plugin.app.workspace;
      const iterate = workspace.iterateAllLeaves;
      vi.spyOn(workspace, "iterateAllLeaves").mockImplementation((callback) => {
        iterate.call(workspace, callback);
        callback(peer);
      });
      const draft = harness.controller.prepareKeyboardReorder(harness.leaf.containerEl);
      expect(draft).not.toBeNull();
      const submitted = draft?.submit({ action: "down", sourceProperty: "flow", sourceIndex: 0 });
      if (stage === "while this transaction settles") peerContent = newer;

      expect(await submitted).toBe(stage === "host propagation");
      expect(harness.editor.transaction).toHaveBeenCalledTimes(stage === "before this transaction" ? 0 : 1);
      expect(harness.leaf.view.setViewData).toHaveBeenCalledTimes(stage === "host propagation" ? 1 : 0);
      expect(harness.leaf.view.requestSave).toHaveBeenCalledTimes(stage === "host propagation" ? 1 : 0);
      expect(peerContent).toBe(stage === "host propagation" ? original : newer);
      harness.cleanup();
    },
  );

  it("rejects a dragged value changed in the editor before release", async () => {
    const raf = installRafHarness();
    const harness = createHarness();

    dispatchPointer(harness.pill, "pointerdown", 10);
    dispatchPointer(document, "pointermove", 250);
    raf.flush();
    harness.editor.setContent("---\nflow: [external-alpha, beta]\n---\n");
    dispatchPointer(document, "pointerup", 250);

    await vi.waitFor(() => expect(noticeSpy).toHaveBeenCalledTimes(1));
    expect(harness.editor.transaction).not.toHaveBeenCalled();
    expect(harness.editor.getContent()).toBe("---\nflow: [external-alpha, beta]\n---\n");
    expect(noticeSpy).toHaveBeenCalledWith(
      "Property Order: the Properties panel no longer matches the note. Reopen the note before moving more values.",
    );
    harness.cleanup();
  });
  it.each([
    { action: "down" as const, sourceIndex: 0 },
    { action: "up" as const, sourceIndex: 1 },
  ])("reorders with the keyboard draft using one guarded transaction: $action", async (request) => {
    const harness = createHarness();
    harness.settings.enablePropertyValueDrag = false;
    const draft = harness.controller.prepareKeyboardReorder(harness.leaf.containerEl);
    expect(draft?.properties).toEqual([{ key: "flow", values: ["alpha", "beta"], canSource: true }]);
    expect(await draft?.submit({ ...request, sourceProperty: "flow" })).toBe(true);
    expect(harness.editor.getContent()).toBe("---\nflow: [beta, alpha]\n---\n");
    expect(harness.editor.transaction).toHaveBeenCalledOnce();
    expect(harness.leaf.view.requestSave).toHaveBeenCalledOnce();
    expect(harness.editor.focus).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("moves to another property with the keyboard even when pointer moves are disabled", async () => {
    const harness = createHarness();
    harness.settings.enablePropertyValueDrag = false;
    harness.settings.enableCrossPropertyDrag = false;
    harness.editor.setContent("---\nflow: [alpha, beta]\ntarget: [gamma]\n---\n");
    addScalarBackedListProperty(harness, "target", "gamma");
    const draft = harness.controller.prepareKeyboardReorder(harness.leaf.containerEl);
    expect(await draft?.submit({ action: "move", sourceProperty: "flow", sourceIndex: 0, targetProperty: "target" })).toBe(true);
    expect(harness.editor.getContent()).toBe("---\nflow: [beta]\ntarget: [gamma, alpha]\n---\n");
    expect(harness.editor.transaction).toHaveBeenCalledOnce();
    harness.cleanup();
  });

  it.each([
    { sourceIndex: 29, targetIndex: 0, first: "value-29", last: "value-28" },
    { sourceIndex: 0, targetIndex: 29, first: "value-1", last: "value-0" },
    { sourceIndex: 29, targetIndex: 14, first: "value-0", last: "value-28" },
  ])("moves directly from $sourceIndex to $targetIndex in one transaction", async (request) => {
    const harness = createHarness();
    const values = Array.from({ length: 30 }, (_, index) => `value-${index}`);
    const original = `---\nflow: [${values.join(", ")}]\n---\n`;
    harness.editor.setContent(original);
    rerenderHostListProperties(harness.leaf.containerEl, original);
    const draft = harness.controller.prepareKeyboardReorder(harness.leaf.containerEl)!;
    expect(Object.isFrozen(draft.properties)).toBe(true);
    expect(Reflect.set(draft.properties[0]!.values, "0", "changed")).toBe(false);
    expect(await draft.submit({ action: "position", sourceProperty: "flow", ...request })).toBe(true);
    const actual = getFrontmatterTextListPropertyValues(harness.editor.getContent(), "flow")!;
    expect(actual).toHaveLength(30);
    expect(actual[0]).toBe(request.first);
    expect(actual.at(-1)).toBe(request.last);
    expect(actual[request.targetIndex]).toBe(`value-${request.sourceIndex}`);
    expect([...actual].sort()).toEqual([...values].sort());
    expect(harness.editor.transaction).toHaveBeenCalledOnce();
    expect(harness.leaf.view.requestSave).toHaveBeenCalledOnce();
    harness.cleanup();
  });

  it("moves the selected duplicate by index with its attached comment", async () => {
    const harness = createHarness();
    const original = "---\nflow:\n  - alpha # first\n  - beta\n  - alpha # second\n  - gamma\n---\n";
    harness.editor.setContent(original);
    rerenderHostListProperties(harness.leaf.containerEl, original);
    const draft = harness.controller.prepareKeyboardReorder(harness.leaf.containerEl)!;
    expect(await draft.submit({ action: "position", sourceProperty: "flow", sourceIndex: 2, targetIndex: 0 })).toBe(true);
    expect(harness.editor.getContent()).toBe("---\nflow:\n  - alpha # second\n  - alpha # first\n  - beta\n  - gamma\n---\n");
    expect(harness.editor.transaction).toHaveBeenCalledOnce();
    harness.cleanup();
  });

  it("moves a scalar-backed native list into an empty target with the same text normalization", async () => {
    const harness = createHarness();
    addListTypeMismatchProperty(harness, "number", "12");
    addEmptyListProperty(harness, "target");
    harness.container.closest(".metadata-property")?.remove();
    harness.editor.setContent("---\nnumber: 12\ntarget: []\n---\n");
    const draft = harness.controller.prepareKeyboardReorder(harness.leaf.containerEl);
    expect(await draft?.submit({ action: "move", sourceProperty: "number", sourceIndex: 0, targetProperty: "target" })).toBe(true);
    expect(getFrontmatterTextListPropertyValues(harness.editor.getContent(), "target")).toEqual(["12"]);
    expect(harness.editor.getContent()).toContain('target: ["12"]');
    harness.cleanup();
  });

  it("rejects a keyboard move when the host reuses the selected pill in another property", async () => {
    const harness = createHarness();
    const other = addScalarBackedListProperty(harness, "other", "delta");
    addEmptyListProperty(harness, "destination");
    const original = "---\nflow: [alpha, beta]\nother: [delta]\ndestination: []\n---\n";
    harness.editor.setContent(original);
    const draft = harness.controller.prepareKeyboardReorder(harness.leaf.containerEl)!;
    const selected = harness.pill;
    selected.replaceWith(selected.cloneNode(true));
    other.pill.replaceWith(selected);
    selected.textContent = "delta";

    expect(await draft.submit({
      action: "move", sourceProperty: "flow", sourceIndex: 0, targetProperty: "destination",
    })).toBe(false);
    expect(harness.editor.getContent()).toBe(original);
    expect(harness.editor.transaction).not.toHaveBeenCalled();
    expect(harness.leaf.view.requestSave).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it.each(["hidden-source", "hidden-target", "ambiguous-target", "hidden-on-blur"])("rejects a keyboard draft after a row becomes %s", async (change) => {
    const harness = createHarness();
    const destination = addScalarBackedListProperty(harness, "target", "gamma");
    const original = "---\nflow: [alpha, beta]\ntarget: [gamma]\n---\n";
    harness.editor.setContent(original);
    const draft = harness.controller.prepareKeyboardReorder(harness.leaf.containerEl)!;
    const row = change === "hidden-source"
      ? harness.container.closest<HTMLElement>(".metadata-property")!
      : destination.property;
    const redraw = () => {
      row.after(row.cloneNode(true));
      if (change !== "ambiguous-target") row.hidden = true;
    };
    if (change === "hidden-on-blur") {
      const input = document.createElement("input");
      row.append(input);
      input.focus();
      input.addEventListener("blur", redraw, { once: true });
    } else {
      redraw();
    }

    expect(await draft.submit({
      action: "move", sourceProperty: "flow", sourceIndex: 0, targetProperty: "target",
    })).toBe(false);
    expect(harness.editor.getContent()).toBe(original);
    expect(harness.editor.transaction).not.toHaveBeenCalled();
    expect(harness.leaf.view.requestSave).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it.each(["rename", "replacement", "vault-replacement", "editor", "content", "dom"])("rejects a stale position draft after %s", async (change) => {
    const harness = createHarness();
    const original = harness.editor.getContent();
    const draft = harness.controller.prepareKeyboardReorder(harness.leaf.containerEl);
    if (change === "rename") harness.file.path = "Renamed.md";
    if (change === "replacement") harness.leaf.view.file = { path: harness.file.path } as TFile;
    if (change === "vault-replacement") vi.spyOn(harness.plugin.app.vault, "getAbstractFileByPath").mockReturnValue({ ...harness.file });
    if (change === "editor") harness.leaf.view.editor = createEditorHarness(original).instance;
    if (change === "content") harness.editor.setContent(`${original}new body\n`);
    if (change === "dom") harness.container.remove();
    expect(await draft?.submit({ action: "position", sourceProperty: "flow", sourceIndex: 0, targetIndex: 1 })).toBe(false);
    if (change === "content") {
      expect(noticeSpy).toHaveBeenCalledWith("Property Order: the note changed before the move was applied. Try again.");
    }
    expect(harness.editor.transaction).not.toHaveBeenCalled();
    expect(harness.leaf.view.requestSave).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it.each(["cancel", "unload", "superseded"])("invalidates an unused keyboard draft on %s", async (change) => {
    const harness = createHarness();
    const draft = harness.controller.prepareKeyboardReorder(harness.leaf.containerEl);
    if (change === "cancel") draft?.cancel();
    if (change === "unload") harness.controller.dispose();
    if (change === "superseded") harness.controller.prepareKeyboardReorder(harness.leaf.containerEl);
    expect(await draft?.submit({ action: "down", sourceProperty: "flow", sourceIndex: 0 })).toBe(false);
    expect(harness.editor.transaction).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it.each(["down", "position"] as const)("prevents duplicate %s submissions and reconciles exact undo without another write", async (action) => {
    const harness = createHarness();
    const original = harness.editor.getContent();
    Object.assign(harness.leaf.view, {
      getFile: () => harness.file,
      metadataEditor: {
        containerEl: harness.leaf.containerEl.querySelector(".metadata-container"),
        owner: harness.leaf.view,
        synchronize: () => rerenderHostListProperties(harness.leaf.containerEl, harness.editor.getContent()),
      },
    });
    vi.mocked(parseYaml).mockReturnValue({ flow: ["alpha", "beta"] });
    const draft = harness.controller.prepareKeyboardReorder(harness.leaf.containerEl);
    const request = { action, sourceProperty: "flow", sourceIndex: 0, targetIndex: 1 };
    const first = draft?.submit(request);
    expect(await draft?.submit(request)).toBe(false);
    expect(await first).toBe(true);
    harness.editor.setContent(original);
    harness.editorChange();
    await vi.waitFor(() => expect(Array.from(harness.leaf.containerEl.querySelectorAll(".multi-select-pill")).map((pill) => pill.textContent)).toEqual(["alpha", "beta"]));
    expect(harness.editor.transaction).toHaveBeenCalledOnce();
    expect(harness.leaf.view.requestSave).toHaveBeenCalledOnce();
    harness.cleanup();
  });

  it("reconciles the visible keyboard target even if a hidden duplicate row remains attached", async () => {
    const harness = createHarness();
    const row = harness.container.closest<HTMLElement>(".metadata-property")!;
    const hidden = row.cloneNode(true) as HTMLElement;
    hidden.hidden = true;
    row.after(hidden);

    const draft = harness.controller.prepareKeyboardReorder(harness.leaf.containerEl);
    expect(await draft?.submit({ action: "down", sourceProperty: "flow", sourceIndex: 0 })).toBe(true);
    expect(Array.from(row.querySelectorAll(".multi-select-pill"), (pill) => pill.textContent)).toEqual(["beta", "alpha"]);
    expect(noticeSpy).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it.each(["hidden", "aria", "display", "duplicate", "duplicate-scalar", "unsupported"])("does not offer hidden or ambiguous native lists: %s", (change) => {
    const harness = createHarness();
    const property = harness.container.closest<HTMLElement>(".metadata-property");
    if (change === "hidden" && property) property.hidden = true;
    if (change === "aria") property?.setAttribute("aria-hidden", "true");
    if (change === "display" && property) property.style.display = "none";
    if (change === "duplicate" && property) property.after(property.cloneNode(true));
    if (change === "duplicate-scalar") addScalarProperty(harness, "flow");
    if (change === "unsupported") harness.editor.setContent("---\nflow: [{nested: alpha}, beta]\n---\n");
    expect(harness.controller.prepareKeyboardReorder(harness.leaf.containerEl)).toBeNull();
    expect(harness.editor.transaction).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it.each([
    { action: "up" as const, sourceProperty: "flow", sourceIndex: 0 },
    { action: "down" as const, sourceProperty: "flow", sourceIndex: 1 },
    { action: "up" as const, sourceProperty: "unknown", sourceIndex: 1 },
    { action: "up" as const, sourceProperty: "flow", sourceIndex: -1 },
    { action: "up" as const, sourceProperty: "flow", sourceIndex: 0.5 },
    { action: "move" as const, sourceProperty: "flow", sourceIndex: 0, targetProperty: "flow" },
    { action: "move" as const, sourceProperty: "flow", sourceIndex: 0, targetProperty: "missing" },
    { action: "position" as const, sourceProperty: "flow", sourceIndex: 0, targetIndex: 0 },
    { action: "position" as const, sourceProperty: "flow", sourceIndex: 0 },
    { action: "position" as const, sourceProperty: "flow", sourceIndex: 0, targetIndex: -1 },
    { action: "position" as const, sourceProperty: "flow", sourceIndex: 0, targetIndex: 2 },
    { action: "position" as const, sourceProperty: "flow", sourceIndex: 0, targetIndex: 0.5 },
    { action: "position" as const, sourceProperty: "flow", sourceIndex: 0, targetIndex: Number.NaN },
  ])("does not write a keyboard boundary or invalid selection: $action/$sourceIndex/$targetProperty", async (request) => {
    const harness = createHarness();
    const draft = harness.controller.prepareKeyboardReorder(harness.leaf.containerEl);
    expect(await draft?.submit(request)).toBe(false);
    expect(harness.editor.transaction).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it.each(["ignored", "diverged", "save-failed", "applied-throw"])("uses the shared keyboard result reconciliation for %s", async (outcome) => {
    const harness = createHarness();
    const transaction = harness.editor.transaction.getMockImplementation() as ((value: EditorTransaction) => void) | undefined;
    if (outcome === "ignored") harness.editor.transaction.mockImplementation(() => undefined);
    if (outcome === "diverged") harness.editor.transaction.mockImplementation(() => harness.editor.setContent("third-party content"));
    if (outcome === "save-failed") vi.mocked(harness.leaf.view.requestSave).mockImplementation(() => { throw new Error("save"); });
    if (outcome === "applied-throw") harness.editor.transaction.mockImplementation((value: EditorTransaction) => { transaction?.(value); throw new Error("after apply"); });
    const draft = harness.controller.prepareKeyboardReorder(harness.leaf.containerEl);
    expect(await draft?.submit({ action: "down", sourceProperty: "flow", sourceIndex: 0 })).toBe(outcome === "save-failed" || outcome === "applied-throw");
    expect(harness.editor.transaction).toHaveBeenCalledOnce();
    if (outcome === "diverged") expect(harness.editor.getContent()).toBe("third-party content");
    if (outcome === "ignored" || outcome === "diverged") expect(harness.leaf.view.setViewData).not.toHaveBeenCalled();
    harness.cleanup();
  });

  it("settles an already-applied keyboard transaction after unload only on its original document", async () => {
    const harness = createHarness();
    const apply = harness.editor.transaction.getMockImplementation() as ((value: EditorTransaction) => void) | undefined;
    harness.editor.transaction.mockImplementation((transaction: EditorTransaction) => {
      apply?.(transaction);
      harness.controller.dispose();
    });
    const draft = harness.controller.prepareKeyboardReorder(harness.leaf.containerEl);
    expect(await draft?.submit({ action: "down", sourceProperty: "flow", sourceIndex: 0 })).toBe(false);
    expect(harness.editor.transaction).toHaveBeenCalledOnce();
    expect(harness.leaf.view.requestSave).toHaveBeenCalledOnce();
    expect(harness.editor.getContent()).toBe("---\nflow: [beta, alpha]\n---\n");
    harness.cleanup();
  });

  it.each(["rename", "replacement", "vault-replacement"])("does not finalize an applied keyboard transaction on a rebound document: %s", async (change) => {
    const harness = createHarness();
    const apply = harness.editor.transaction.getMockImplementation() as ((value: EditorTransaction) => void) | undefined;
    harness.editor.transaction.mockImplementation((transaction: EditorTransaction) => {
      apply?.(transaction);
      if (change === "rename") harness.file.path = "Moved.md";
      else if (change === "replacement") harness.leaf.view.file = { path: harness.file.path } as TFile;
      else vi.spyOn(harness.plugin.app.vault, "getAbstractFileByPath").mockReturnValue({ ...harness.file });
    });
    const draft = harness.controller.prepareKeyboardReorder(harness.leaf.containerEl);
    await draft?.submit({ action: "down", sourceProperty: "flow", sourceIndex: 0 });
    expect(harness.editor.transaction).toHaveBeenCalledOnce();
    expect(harness.leaf.view.requestSave).not.toHaveBeenCalled();
    expect(harness.leaf.view.setViewData).not.toHaveBeenCalled();
    harness.cleanup();
  });


});
