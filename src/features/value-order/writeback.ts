import type { Editor, MarkdownView } from "obsidian";

import {
  diagnoseFrontmatterReorder,
  createTextListReader,
  haveSameTextListValues,
  planFrontmatterListPropertyMove,
  planFrontmatterListPropertyReorder,
} from "../../core/frontmatter";
import type { TranslationKey } from "../../shared/i18n";
import type { ListWritebackFormat } from "../../shared/types";
import { commitHiddenFrontmatterEditorTransaction } from "../../obsidian/editor-transaction";
import type { PropertyPillContext } from "../../obsidian/properties-dom";
import type { DropTarget } from "./types";

export type ValueWritebackResult =
  | { status: "aborted"; committedContent: string }
  | { status: "conflict" }
  | { status: "diagnostic"; messageKey: TranslationKey }
  | {
      status: "failed";
      reason: "position-resolution-threw" | "transaction-ignored" | "transaction-threw";
    }
  | { status: "diverged"; actualContent: string }
  | {
      status: "persistence-failed";
      changedPropertyKeys: readonly string[];
      committedContent: string;
      previousContent: string;
    }
  | { status: "skipped" }
  | {
      status: "written";
      changedPropertyKeys: readonly string[];
      committedContent: string;
      previousContent: string;
    };

interface ValueWritebackOptions {
  canFinalize?: () => boolean;
  canWrite?: () => boolean;
  peersShowContent?: (original: string, committed?: string) => boolean;
  editor: Editor;
  expectedContent: string | null;
  sourceContext: PropertyPillContext;
  target: DropTarget;
  view: MarkdownView;
  writebackFormat: ListWritebackFormat;
}

export async function writePropertyValueDrop(
  options: ValueWritebackOptions,
): Promise<ValueWritebackResult> {
  if (options.expectedContent == null || options.canWrite?.() === false) {
    return { status: "conflict" };
  }

  const expectedContent = options.expectedContent;
  const currentContent = options.editor.getValue();
  const sourceKey = options.sourceContext.propertyKey;
  const targetKey = options.target.context.propertyKey;
  const readCurrent = createTextListReader(currentContent);
  if (expectedContent !== currentContent) {
    const readExpected = createTextListReader(expectedContent);
    const changedKeys = options.target.mode === "move" ? [sourceKey, targetKey] : [sourceKey];
    if (changedKeys.some((key) => !haveSameTextListValues(readExpected(key), readCurrent(key)))) {
      return { status: "conflict" };
    }
  }
  if (options.canWrite?.() === false) return { status: "conflict" };

  const targetSlot = options.target.slot === "append"
    ? (readCurrent(targetKey)?.values.length ?? 0)
    : options.target.slot;

  const rewritePlan =
    options.target.mode === "reorder"
      ? planFrontmatterListPropertyReorder(currentContent, {
          normalizeAsTextList: true,
          propertyKey: options.sourceContext.propertyKey,
          sourceIndex: options.sourceContext.sourceIndex,
          targetSlot,
          writebackFormat: options.writebackFormat,
        })
      : planFrontmatterListPropertyMove(currentContent, {
          normalizeAsTextList: true,
          sourcePropertyKey: options.sourceContext.propertyKey,
          targetPropertyKey: options.target.context.propertyKey,
          sourceIndex: options.sourceContext.sourceIndex,
          targetSlot,
          writebackFormat: options.writebackFormat,
        });

  if (rewritePlan == null) {
    const diagnosticMessageKey = getWritebackFailureMessageKey(
      currentContent,
      options.sourceContext.propertyKey,
      options.target,
    );

    return diagnosticMessageKey == null
      ? { status: "skipped" }
      : { status: "diagnostic", messageKey: diagnosticMessageKey };
  }

  const nextContent = rewritePlan.content;

  if (nextContent === currentContent) {
    return { status: "skipped" };
  }

  const changedPropertyKeys =
    options.target.mode === "reorder"
      ? [options.sourceContext.propertyKey]
      : [options.sourceContext.propertyKey, options.target.context.propertyKey];

  let changes: Array<{
    from: ReturnType<Editor["offsetToPos"]>;
    text: string;
    to: ReturnType<Editor["offsetToPos"]>;
  }>;

  try {
    changes = rewritePlan.changes
      .slice()
      .sort((left, right) => left.fromOffset - right.fromOffset)
      .map((change) => ({
        from: options.editor.offsetToPos(change.fromOffset),
        text: change.text,
        to: options.editor.offsetToPos(change.toOffset),
      }));
  } catch (error) {
    console.warn("Property Order: failed to resolve editor positions for value drag", error);
    return { status: "failed", reason: "position-resolution-threw" };
  }

  if (options.canWrite?.() === false || options.editor.getValue() !== currentContent) {
    return { status: "conflict" };
  }

  const commitResult = await commitHiddenFrontmatterEditorTransaction({
    canFinalize: options.canFinalize,
    peersShowContent: options.peersShowContent,
    changes,
    editor: options.editor,
    expectedContent: nextContent,
    originalContent: currentContent,
    view: options.view,
  });

  if (commitResult.status === "conflict") return commitResult;

  if (commitResult.status === "committed") {
    return {
      status: "written",
      changedPropertyKeys,
      committedContent: nextContent,
      previousContent: currentContent,
    };
  }

  if (commitResult.status === "ignored") {
    return {
      status: "failed",
      reason: commitResult.transactionThrew ? "transaction-threw" : "transaction-ignored",
    };
  }

  if (commitResult.status === "aborted") {
    return { status: "aborted", committedContent: commitResult.actualContent };
  }

  if (commitResult.status === "persistence-failed") {
    return {
      status: "persistence-failed",
      changedPropertyKeys,
      committedContent: commitResult.actualContent,
      previousContent: currentContent,
    };
  }

  return { status: "diverged", actualContent: commitResult.actualContent };
}

function getDiagnosticMessageKey(
  diagnosis: ReturnType<typeof diagnoseFrontmatterReorder>,
): TranslationKey | null {
  return diagnosis === "no_frontmatter"
    ? "notice.noFrontmatter"
    : diagnosis === "property_not_found"
      ? "notice.propertyNotFound"
      : diagnosis === "unsupported_property"
        ? "notice.unsupportedProperty"
        : null;
}

function getWritebackFailureMessageKey(
  content: string,
  sourcePropertyKey: string,
  target: DropTarget,
): TranslationKey | null {
  const sourceDiagnosis = diagnoseFrontmatterReorder(content, sourcePropertyKey);

  if (target.mode === "reorder" || sourceDiagnosis !== "ok") {
    return getDiagnosticMessageKey(sourceDiagnosis);
  }

  const targetDiagnosis = diagnoseFrontmatterReorder(content, target.context.propertyKey);
  return getDiagnosticMessageKey(targetDiagnosis) ?? "notice.unsupportedProperty";
}
