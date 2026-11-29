import type { Editor, EditorChange, MarkdownView } from "obsidian";

import { viewShowsContent } from "./pane-context";

const HIDDEN_FRONTMATTER_COMPATIBILITY_ORIGIN = "set";

export type EditorTransactionCommitResult =
  | { status: "aborted"; actualContent: string }
  | { status: "conflict" }
  | { status: "committed"; transactionThrew: boolean }
  | { status: "diverged"; actualContent: string }
  | { status: "ignored"; transactionThrew: boolean }
  | { status: "persistence-failed"; actualContent: string };

interface EditorTransactionCommitOptions {
  canFinalize?: () => boolean;
  peersShowContent?: (original: string, committed?: string) => boolean;
  changes: readonly EditorChange[];
  editor: Editor;
  expectedContent: string;
  originalContent: string;
  view: MarkdownView;
}

/**
 * Commits one atomic edit through Obsidian's public editor and schedules the
 * owning view for persistence only after the resulting buffer is exact.
 *
 * Obsidian 1.12.x filters hidden-frontmatter transactions against the old
 * frontmatter boundary unless the transaction carries the host's `set`
 * compatibility origin. That origin does not schedule the normal view save,
 * so both details stay encapsulated here instead of leaking into feature code.
 */
export async function commitHiddenFrontmatterEditorTransaction(
  options: EditorTransactionCommitOptions,
): Promise<EditorTransactionCommitResult> {
  const originalMode = options.view.getMode();
  if (!canFinalizeTransaction(options.canFinalize)) {
    return { status: "aborted", actualContent: options.editor.getValue() };
  }

  if (!viewShowsContent(options.view, options.originalContent)
    || options.peersShowContent?.(options.originalContent) === false) return { status: "conflict" };

  let transactionThrew = false;

  try {
    options.editor.transaction(
      { changes: [...options.changes] },
      HIDDEN_FRONTMATTER_COMPATIBILITY_ORIGIN,
    );
  } catch (error) {
    transactionThrew = true;
    console.warn("Property Order: editor transaction threw during value drag", error);
  }

  await waitForEditorSettlement(options.view);

  const actualContent = options.editor.getValue();

  if (actualContent === options.expectedContent) {
    if (options.view.getMode() !== originalMode || !canFinalizeTransaction(options.canFinalize)) {
      return { status: "persistence-failed", actualContent };
    }

    if (!viewShowsContent(options.view, actualContent, options.originalContent)
      || options.peersShowContent?.(options.originalContent, actualContent) === false) {
      return { status: "diverged", actualContent };
    }

    try {
      options.view.setViewData(options.expectedContent, false);
    } catch (error) {
      console.warn("Property Order: failed to reload Properties after value drag", error);
    }

    const reloadedContent = options.editor.getValue();

    if (reloadedContent !== options.expectedContent || !viewShowsContent(options.view, reloadedContent)) {
      return { status: "diverged", actualContent: reloadedContent };
    }

    if (options.view.getMode() !== originalMode || !canFinalizeTransaction(options.canFinalize)) {
      return { status: "persistence-failed", actualContent: reloadedContent };
    }
    if (options.peersShowContent?.(options.originalContent, reloadedContent) === false) {
      return { status: "diverged", actualContent: reloadedContent };
    }

    try {
      options.view.requestSave();
    } catch (error) {
      console.warn("Property Order: failed to request persistence after value drag", error);
      return { status: "persistence-failed", actualContent: reloadedContent };
    }

    return { status: "committed", transactionThrew };
  }

  return actualContent === options.originalContent
    ? { status: "ignored", transactionThrew }
    : { status: "diverged", actualContent };
}

function waitForEditorSettlement(view: MarkdownView): Promise<void> {
  const targetWindow = view.containerEl.ownerDocument.defaultView;

  if (targetWindow == null) {
    return Promise.resolve();
  }

  return new Promise((resolve) => targetWindow.setTimeout(resolve, 0));
}

function canFinalizeTransaction(canFinalize: (() => boolean) | undefined): boolean {
  if (canFinalize == null) {
    return true;
  }

  try {
    return canFinalize();
  } catch (error) {
    console.warn("Property Order: failed to verify value-drag ownership", error);
    return false;
  }
}
