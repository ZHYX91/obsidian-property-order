---
source_language: zh-CN
translation_of: architecture.zh-CN.md
translation_status: synced
---

# Property Order — Architecture

This document mirrors the authoritative current Chinese architecture. If the implementation, tests, or this translation conflict with `architecture.zh-CN.md`, the Chinese document defines the intended boundaries and contracts.

## Goals and Non-goals

The plugin enhances three surfaces in Obsidian Properties: values in top-level YAML list properties, native property-key suggestions, and native property-value suggestions. It provides cross-platform same-property drag, same-note cross-property moves, three YAML writeback modes, and native key/value-suggestion ordering.

Nested lists, object lists, multiline flow sequences, source-mode dragging, and cross-file moves remain out of scope and fail closed. Separate modules own parsing, interaction, DOM, and Vault responsibilities.

## Layers and Dependency Direction

Dependencies point inward toward the pure core:

1. `src/core/`: pure TypeScript rules with no Obsidian imports or browser DOM access.
   - `frontmatter/`: frontmatter bounds, top-level flow/block list parsing, diagnostics, and localized rewrites.
   - `suggestions/`: hide, deduplicate, pin, place at the bottom, and sort suggestion keys and values; its property-name comparator is the single ordering implementation shared by settings and native menus.
   - `interaction/`: pointer-drag state transitions and document identity guards.
2. `src/features/`: feature orchestration.
   - `value-order/`: owns pointer sessions and command-palette selection, connecting pane context, semantic plans, minimal writeback, post-commit reconciliation, and pane recovery feedback. Both entry points share the content-commit and recovery boundaries.
   - `key-order/`: observes suggestion menus, applies pure ordering rules, bridges keyboard selection to the visible suggestion order, and manages confirmed property-name strict MRU through the recent tracker and device-local store.
   - `value-suggestions/`: resolves grouped per-property behaviors, enhances recognizable native popups, tracks confirmed device-local selection frequency, injects explicit custom preset candidates, renders its own fallback popup when no native value popup exists, and restores exact host state when enhancement no longer applies.
3. `src/obsidian/`: the Obsidian and DOM adapter boundary.
   - `properties-dom.ts`: Properties containers, pills, and property-name detection.
   - `native-suggest-dom.ts`: native property-key and property-value suggestion recognition.
   - `pane-context.ts`: workspace leaf and file resolution.
   - `editor-transaction.ts`: host compatibility, exact verification, public Properties reload, and persistence for public editor transactions.
   - `metadata.ts`: candidate-key and containing-Markdown-note-count conversion from top-level frontmatter through public Vault enumeration and per-file Metadata Cache APIs. The settings UI and suggestion controller share one invalidatable cache. During drag targeting, cached storage shape can only corroborate positive native type evidence; it never defines a property type by itself.
   - `property-types.ts`: read-only property-type evidence for suggestion presentation. It resolves the hidden config path through the public `Vault.configDir`, reads `types.json` through `DataAdapter`, maps only Obsidian's known stored type names plus built-in defaults, and preserves unsupported or unregistered types as `unknown`. This registry never authorizes value dragging or frontmatter writes.
4. `src/app/`: plugin lifecycle, settings persistence, and settings UI; existing property names are presented and filtered through Obsidian's public `AbstractInputSuggest` API.
5. `src/shared/`: versioned settings, shared types, the locale catalog, and complete interface dictionaries.

`writeback.ts`, `pane-context.ts`, and the DOM adapters provide testable content-writeback, pane-identity, and Properties-surface boundaries. New collaborators follow the same dependency direction and do not create another content-commit path.

## Localized Frontmatter Rewrite Contract

`src/core/frontmatter/index.ts` keeps the stable public API while responsibilities are split across:

- `bounds.ts` reads physical lines through the first closing delimiter, accounting for a BOM and each LF, CRLF or CR separator independently.
- `property-reader.ts` indexes the top-level keys and UTF-16 offsets in one immutable frontmatter snapshot. Duplicate keys have no editable entry. Only a colon followed by a space, tab, or line ending separates a top-level block key from its value. An unseparated colon can be part of a plain scalar or key. A top-level explicit, tagged, anchored, or alias key makes the text index read-only because it can identify the same property as an ordinary key. Implicit numeric, Boolean, and null keys delimit adjacent values and block writes to any colliding property name. Quoted literal names remain editable when their host names are unique. Keyboard choices and multi-row alignment share the index across all visible properties.
- `property-line.ts`: top-level property-head scanning, including safely decoded quoted keys and keys containing colons.
- `flow-list.ts`: bracket-list scanning and safe item separation.
- `block-list.ts`: bullet items, comments, blank lines, and item-style recognition.
- `scalar.ts`: scalar extraction, safe quoting, and inline-comment separation.
- `text-list.ts`: conversion of non-string host text-list tokens into strings from their original spelling while retaining item position and attachable comments.
- `rewrite.ts`: same-property reorder, cross-property move, and output-format selection.
- `diagnostics.ts` and `types.ts`: diagnosable results and shared models.

The pure rewrite replaces only the affected source/target property slices; it never stringifies the whole YAML document. Body text and unaffected properties remain textually unchanged. In `preserve` mode, affected lists also retain every representable quote, comment, blank line, item style, and the original physical line separators where possible. A growing block follows its local line-ending convention and keeps its final separator before the next key or closing delimiter. Runtime drag writeback commits that minimal logical change through Obsidian's editor so unsaved text and undo history remain authoritative. Obsidian 1.12.7 serializes an edited CRLF/CR note as LF even for an ordinary manual edit; Property Order deliberately does not add a second Vault write to fight that host behavior.

Scalar parsing mirrors the YAML core-schema types exposed by Obsidian: null, boolean, number (including infinity and NaN), and string remain distinct, and Metadata/writeback conflict snapshots compare both kind and canonical value. The generic pure YAML API preserves these types by default. Runtime drag has already confirmed an Obsidian native multi-value text editor, so `text-list.ts` converts non-string items in every affected property into strings during a successful operation. Conversion uses original token spelling: `0xFF` becomes `"0xFF"`, not `"255"`, and an empty block item becomes `""`; existing string tokens retain their spelling under `preserve`.

| Current format | `preserve` | `flow` | `block` |
| --- | --- | --- | --- |
| flow | Keep flow and original scalar spelling | Flow with safely normalized scalars | Block with safely normalized scalars |
| block | Keep block style, item style, comments, and blank lines | Flow; block-only item comments/blank lines may be discarded | Block; safely normalize while retaining attachable comments |
| empty flow | `[]` | `[]` | Empty block head |
| empty block | Empty block head | `[]` | Empty block head |
| scalar | Minimal inline flow conversion; explicit null is empty | Flow | Block |

Missing properties, unsupported values, index conflicts, and content conflicts return diagnostics without partial writes. Single/double quotes and scalars containing commas or `#` must parse safely. A property-head inline comment must retain valid whitespace when converted to flow form.

## Property-value Edit Transaction

`value-edit-session.ts` defines one edit’s identity and content snapshot. `property-value-reconciler.ts` handles only original/committed UI reconciliation and later undo/redo; `properties-refresh-notices.ts` owns pane-local recovery messages and listener cleanup. `src/app/keyboard-value-order-modal.ts` owns one-shot selection and submission state. Updating does not steal modal focus, and closing uses Obsidian Modal’s focus restoration without an extra manual focus call. `property-list-alignment.ts` shares native-list/text checks between entry and reconciliation.

The keyboard command captures source properties, values, the file object, and editor text from visible native Properties in the current Markdown pane. Captured property and value arrays are immutable. Dialog actions to move up, down, to a specific/first/last position, or to the end of another property express intent only. Same-property destinations are final indices; after range and no-op checks, each converts to one insertion slot instead of repeating adjacent moves. Confirmation rechecks the captured identity and content before entering the same semantic plan, minimal `editor.transaction()`, exact-commit verification, save, and UI-recovery flow as pointer operations. Cancellation before submission creates no transaction. During updating, the dialog waits for the operation to finish; failure or refusal cannot execute the same draft again. Stale selections are not retried automatically. This entry point does not commit through direct Vault writes, private property setters, or manual pill relocation.

`core/interaction/pointer-drag.ts` is the pure state machine. It converts mouse/touch/pen press, movement, long-press timing, release, and interruption into actions such as `start`, `cancel`, and `finish`, without DOM access. `value-drag-controller.ts` only orchestrates actions and resource lifetimes:

1. Capture the source property, source index, exact pill nodes, file path, and the leaf's public `MarkdownView.editor` from the initiating pill, Properties container, and pane. Editor text is the sole content and conflict base. Visible pill order and YAML must agree before the source can be used.
   Capture this identity on pointer press or when the mobile menu opens. Recheck it when the menu action is selected, when the armed pill is pressed, and at the drag threshold. Changes confined to the note body can be retained.
   A drop must hit a visible target in the originating pane. An overlay covering a row cancels the drop even when the pointer is inside that row’s bounds.

2. Let `drop-targeting.ts` resolve one explicit state in the same pane: supported list, supported type-mismatch list, confirmed non-list, or unknown. Normal lists use Obsidian's native multi-value container.

   Obsidian 1.12.7 renders scalar or mixed storage as one type-mismatch field. The plugin accepts that field as list evidence only when both the native list icon and warning are present; it never reads private `types.json`. A scalar mismatch field can be the sole source value or a target.

   A mixed array field cannot identify a source index, so the plugin never guesses one. It may accept an append only when the readable comma-separated display maps unambiguously to the current YAML. A non-list Notice requires positive native non-list evidence corroborated by scalar storage; unknown rows cancel silently.
3. Let `drag-dom.ts` own the preview, indicator, rejected target, and cursor class, but never move, remove, or copy host property pills. Every cancellation path must fully clean them up. Passing over a rejected target emits no Notice; the controller reports it only on release.

4. After pointer release and native-input blur, revalidate the leaf, file, editor, property keys, editor kinds, exact source/target nodes, visible values, and current YAML before planning. Same-property reorder produces one exact property change; cross-property move produces two non-overlapping exact property changes.

   Before writing, both affected fields must still have the same sequence of YAML scalar types and text to be written, including the original spelling of non-string items. A newly created or newly readable target cancels a pending move. Pointer moves also recheck the drag preferences after blur.
   Every change uses the same original editor text as its coordinate base and is committed atomically by one public `editor.transaction()` call. `editor-transaction.ts` isolates the exact origin `"set"` as an Obsidian 1.12.x compatibility detail; feature code must neither duplicate that string nor rely on a private transaction API.

   The visible Markdown and the transaction editor must agree before a reorder begins. Other panes on the same path must show the same Markdown and still own the same file. After the transaction settles, another pane may still show the captured text while Obsidian propagates the edit. Different text cancels the reload or save. Saving requires the full result in the owning pane and editor and the same view mode in which the transaction began. A later Properties refresh also verifies the visible version.

   Ownership is checked again immediately before the transaction. After one host turn, editor text must equal the complete planned result byte-for-byte. If ownership is lost only after the exact result has already been applied, the result is classified as committed content whose persistence was not scheduled, and the user is told to save manually; it is not reported as an aborted no-op.

   Unchanged text is a safe write failure. Any third content state is divergence and is never followed by an automatic rollback transaction. Explicit property-level null is empty; objects, duplicate property keys, and complex structures still fail closed.

The editor remains the only content and conflict base, so unsaved body edits are preserved; one successful same-property or cross-property drag creates exactly one undo step. On pointer release, the controller suppresses the one trailing click produced by that drag and blurs native source/target inputs so Obsidian's focus protection cannot skip component reconstruction.

Only after the editor buffer exactly matches the plan may `editor-transaction.ts` call public `MarkdownView.setViewData(committedContent, false)` to rebuild Properties from that same content, verify that no second text change occurred, and then call public `MarkdownView.requestSave()` to schedule persistence. Identity of the original leaf, file, view, and editor must be revalidated both after the host turn and after reconstruction.

For pointer dragging, once writeback returns an exact commit, the controller calls public `editor.focus()` before its first Properties wait so CodeMirror owns platform undo/redo. After reconstruction and reconciliation, it performs one guarded repair only when focus remains on `body`, the focus owner captured before drag start, a disconnected old node, or an affected Properties row and no post-commit pointer, focus-navigation, or window-intent generation has advanced.

Deliberate user focus invalidates that repair; paths without an exact commit never invoke it. Pre-commit drag/DOM ownership and post-commit document identity are deliberately separate: window blur or plugin unload may clean up drag UI, but must not suppress persistence for an exact commit that still belongs to the original document.

A `requestSave()` exception is a distinct persistence-scheduling failure: editor content remains committed, pointer dragging still receives undo focus, and the user is told to save manually instead of receiving a false divergence warning. Native property setters, direct Vault writes, and manual pill relocation are not writeback or recovery mechanisms.

The controller then proves every affected Properties row against the current valid transaction state. A buffer equal to committed content continues post-commit reconciliation; an exact return to this transaction's original content is a valid immediate undo, and another exact committed state can be redo.

Both states reconcile only from the current buffer, report no divergence, and never replay the transaction; only a third content state is divergence. After initial drag finalization, a public workspace `editor-change` listener retains the exact original/committed pair per pane and schedules a guarded UI-only reconciliation for later undo/redo changes on the same editor.

It never creates a transaction, reloads the view, requests a save, or intercepts a history shortcut; a third content state, pane/file/editor reuse, disconnection, window closure, or controller disposal invalidates the retained pair. If the public view reload still leaves stale UI, `metadata-editor-refresh.ts` extracts frontmatter again from the same editor buffer, creates a fresh property object through public `parseYaml`, and invokes its isolated `metadataEditor.synchronize()` capability only while file, view, editor, document, pane, host owner, host-container ownership, content, and focus guards for affected list rows still resolvable from the current DOM all hold.

The adapter may only ask the host to rebuild UI and verifies unchanged editor text before and after the call; the controller must verify the buffer again after the host turn before reconciling normal multi-value editors or supported type-mismatch editors. Missing capability, exceptions, or failed verification produce one persistent Notice and Refresh Properties action per original pane.

Every click reselects whichever exact original or committed buffer state is current, retries public `setViewData()` for that state, and uses the same guarded adapter only if needed; a valid undo/redo during the attempt restarts reconciliation from the new current state instead of reporting divergence. Success, failure, or closure in one pane never clears another pane's valid action, and layout changes prune only panes that have disconnected.

Success dismisses the matching Notice, and only a failed retry recommends reopening the note. The plugin never closes or reopens a leaf automatically.

Ineffective writes, active leaf/file/editor change, disappearing or reused DOM, `pointercancel`, Escape, window blur, no-op drop, or content conflict must cancel safely.

On mobile, `PropertyValueOrderController` listens for Obsidian's native property-value `contextmenu` event and uses public `Menu.forEvent` to append one action without suppressing or replacing the host menu. Selecting it arms only that pill for 15 seconds. Its next touch/pen press uses the pure state machine's `startOnMove` path, starts after the mouse-sized movement threshold, and consumes the arm once. Other taps, Escape, timeout, unload, DOM invalidation, and transaction cleanup cancel the state. During the armed press only, a second native context menu and default touch movement are suppressed. If the shared menu cannot be obtained, the helper fails open without changing host behavior.

In the desktop app, touch handling retains the direct two-phase path for touch-capable Windows devices: pills use `touch-action: manipulation`, and a temporary capture, non-passive `touchmove` listener suppresses the browser default only after dragging begins. The capture `contextmenu` listener suppresses the native menu during an active touch or pen drag. An ordinary mouse right-click still opens the menu.

The floating preview locks the source pill's rendered dimensions, stays on one clipped line, and is positioned against its own document's visual viewport (falling back to that window's layout viewport). Oversized previews are reduced and every position is clamped inside the viewport margin, including narrow desktop views and secondary windows. `drag-dom.ts` follows computed inline direction for insertion geometry, including wrapped RTL rows; it edge-scrolls only scrollable hit ancestors or the pane root with a maximum 20-pixel step per frame. A document-owned polite live status announces drag start and target changes, and every cancellation path removes that status together with the preview, indicator, and cursor state.

All three feature controllers use each document as a resource owner. The plugin registers an idempotent controller disposer in its runtime rollback stack before first initialization, and each controller registers the document owner before attaching its first observer or event listener. Partial initialization, window close, and plugin unload release resources in reverse order while isolating individual cleanup failures so the remaining documents are still restored.

## Fail-open Property-key Suggestions

All Obsidian Properties and suggestion-menu selectors live under `src/obsidian/`. While suggestion ordering is enabled, `key-suggestion-controller.ts` collects structural and visibility changes through one MutationObserver per document and coalesces enhancement into one animation frame.

While a grouped property-name menu is visible, its document checks `types.json` once per second.
The registry shares concurrent reads across windows and only reapplies grouping when the type map
changes. Checks stop when no menu remains visible, grouping is disabled, or the document is closed.
A read that finishes after enhancement is disabled or the plugin unloads cannot decorate candidates.

The document-wide observer deliberately ignores character-data churn; a second observer watches text mutations only inside currently tracked property-name suggestion menus. Desktop initialization scans the current document to support a menu that was already open before the plugin was enabled.

Android startup skips that eager whole-document scan and observes menus as they are mounted, avoiding main-thread contention while the WebView incrementally constructs the workspace. Observers are disconnected while the feature is disabled; re-enabling starts observation and explicitly scans the current document.

Reordering is allowed only after the adapter confirms Properties context, a supported menu container, and a common parent for suggestion items.

Enhancement reuses the original nodes and records their native order and visibility. An item is navigable only when neither it nor any ancestor is hidden by the HTML `hidden`/`aria-hidden` states, the plugin hidden class, or computed `display: none` / `visibility: hidden|collapse`. Its keyboard bridge runs only while the property-key editor associated with an enhanced menu still owns focus. It follows visible DOM order for unmodified ArrowUp/Down, Home/End, and PageUp/PageDown; macOS/iOS also supports Ctrl+P/N. Navigation with Shift, Alt, Meta, or other Ctrl combinations remains with the native editor for text selection and caret movement. The bridge directly maintains the native `is-selected` class on visible DOM items; it dispatches no synthetic mousemove and reads or writes no private Obsidian arrays. Enter directly activates the selected visible DOM item and is blocked when every candidate is hidden.

If a row's data key omits Unicode edge spaces shown by its unfocused key editor, the owning pane's current YAML must contain exactly one key with that host spelling and it must match the authored key. Ambiguous or unreadable rows keep native behavior. The lookup reads the frontmatter in that pane only and reuses its parsed key index while the header is unchanged.

The focused editor can enhance one native popup. Explicit ARIA controls or ownership may point to its outer container or a list inside it. Without explicit links, the controller uses a popup within that editor or a single unclaimed visible portal. Ambiguous menus retain native input and ordering. Plugin preset rows in either popup capture their pre-edit value counts at activation and enter the confirmation queue only when the commit succeeds.

Both property-name and property-value suggestions acquire Obsidian's keyboard scope only while their foreground editor is active, so visible-order navigation runs before native host key handling. Editor or window blur releases the scope; background refreshes cannot reacquire it.

Disabling the setting, reusing the menu, closing its window, or unloading the plugin restores native state and removes observers, keyboard listeners, and active-menu references. If native selection cannot be synchronized, the controller restores that menu immediately. An unrecognized menu, incompatible structure, or unreadable candidate text is left unchanged, preserving native input, selection, and dismissal as the fail-open result.

The recent tracker captures only primary pointer-down on an already enhanced property-name candidate, keyboard Enter/Tab candidate activation, or Enter, Tab, change, and focusout commit intent from a property-name editor. Ordinary `input` events update no history, so intermediate typed drafts are not treated as commits.

Hover, arrow-key navigation, and focus alone never write history. Passive change/focusout signals in the same browser task as a candidate or explicit-key action are suppressed, preventing a companion partial draft from becoming a second action without hiding a later independent focusout commit.

At each intent it resolves the owning pane and file again, snapshots the current pre-commit key set from Metadata Cache, then waits for that exact file's `changed` event. A bridged Tab carries its exact `KeyboardEvent` identity so the document listener does not create a second typed action.

Two microtask hops after that same keydown dispatch also snapshot the editor's resolved value, allowing host-scheduled microtasks to settle and covering a stale native selection index without accepting an unrelated cache delta. The store moves the exact cache-confirmed name to the MRU front only when it went from absent to present.

Each document keeps a bounded queue of at most ten short-lived intents so rapid commits from separate panes do not overwrite one another; the queue holds weak editor identities rather than DOM nodes. Deletion, timeout, lost file or document identity, disabled enhancement, clear-history, unload, and unconfirmed commits discard pending items.

The short age guard exists only in memory and is never persisted with history.

## Settings and Live Updates

`src/shared/settings.ts` currently uses schema version 8. Loading migrates legacy keys sequentially, then normalizes unknown or invalid values.

Startup loading reads, decides migration, and publishes runtime settings and their baseline within one shared storage queue operation. If the first read needs migration, a fresh pre-write read is merged with the loaded baseline and current local settings. Replacement current-schema data is never overwritten with the old snapshot; future schemas load compatible fields without automatic writeback. After a write, only fields not changed locally meanwhile are merged, and the persisted baseline is updated. A read completed after unload cannot start a migration write. Failure preserves in-memory settings and the unsaved state; explicit retry follows the ordinary save path. The queue coordinates plugin storage operations only and cannot eliminate external-process changes between the last read and write.

Schema 5 to 6 imports equivalent exact-key value behaviors, and schema 6 to 7 adds opt-in property-type grouping for key suggestions. Schema 7 to 8 moves the original value-rule text into the read-only `valueSuggestionLegacyRules` archive and removes the legacy runtime fields. Grouped settings are the only runtime model. Recent, wildcard, pin, bottom, and hidden rules are not guessed into different behaviors; their preserved text remains available for manual replacement. Pending schema-6/7 upgrades also remove only shadowed assignments generated by the old importer, matching both key and behavior; adopted grouped settings and different explicit modern choices remain intact. Normalization and storage snapshots copy archive arrays independently.

Schema 3 to 4 establishes the new `recent` enum boundary without changing existing `name` or `usage` values. Schema 4 to 5 adds independent, opt-in property-value suggestion settings.

Default arrays and every normalized result use isolated references.

The interface and complete README support 12 languages: English, Simplified Chinese, Traditional Chinese, German, French, Spanish, Portuguese, Russian, Japanese, Korean, Vietnamese, and Arabic (`ar`). Engineering documents retain Simplified Chinese sources paired with English translations.

`src/shared/locale-catalog.ts` supplies one set of language IDs, native names, and their order for settings menus, settings validation, and the README checker. Each dictionary under `src/shared/locales/` must fully implement `TranslationDictionary`, include every key from the English source dictionary, and preserve the name and count of placeholders in each string. Spreading the English dictionary or relying on missing-key fallback does not count as translation.

An explicit plugin language takes precedence. Follow Obsidian reads the host interface language through the public `getLanguage()` API, then normalizes case, underscores, and regional aliases. Chinese `Hans` / `Hant` script markers take precedence over region: `zh-Hans-TW` uses Simplified Chinese and `zh-Hant-CN` uses Traditional Chinese. Without a script marker, `TW`, `HK`, and `MO` use Traditional Chinese; other Chinese regions use Simplified Chinese. Unsupported languages fall back to English. Existing persisted IDs `auto`, `en`, `zh-CN`, and `zh-TW` remain unchanged; adding languages does not require a settings schema change.

Each imperative settings render sets `lang` and `dir` on the plugin-owned `.property-order-settings-content` container. The language comes from `getResolvedLocaleCode()`: resolved `ar` uses RTL and all other supported languages use LTR. Attributes on the reusable host settings container and document remain unchanged. Tab navigation uses the nearest explicit direction for Left/Right, while Home/End still select the logical first and last tabs. Rerendering or closing settings removes that content container through the existing cleanup path and releases the tab animation frame and resize listener. Asynchronous saves never write language or direction to the host container.

Key-suggestion sorting accepts only `name`, `recent`, and `usage`: `name` groups numbers, Latin names, Chinese names by pinyin, then other characters; `recent` uses strict MRU with name order for unrecorded candidates; and `usage` sorts descending by the number of cached Markdown notes containing the property, using the same name comparator for ties.

`usage` remains the compatible persisted enum name and does not mean interaction count. The removed `alphabetical` value has no alias or migration path and falls back to the default `name` mode as invalid input.

The plugin persists the migrated result.

The settings UI and the actual Properties suggestion menu must both call the comparator in `src/core/suggestions/property-names.ts`. `order-keys.ts` applies hidden rules first and expands pinned rules in configured order.

When property-type grouping is enabled, only the middle section is partitioned into Text, List, Number, Checkbox, Date, Date & time, Tags, and unknown groups before the selected sorter runs inside each group; pinned and bottom candidates stay outside those groups. Its middle section places still-present history entries followed by unrecorded name-sorted candidates in `recent`, or applies note count with the name tie-breaker in `usage`; bottom rules apply last.

The pure `explainPropertyKeyRules()` export in that file reuses the exact wildcard matcher and returns each category's first matching rule plus the effective hidden > pinned > bottom placement for settings conflict explanations. Pinned, bottom, and hidden lists share one concrete property-name suggest component.

That component owns only filtering, exclusion of configured values, and selection callbacks; it neither duplicates ordering nor grows into a generic framework unrelated to this feature.

Property-key note counts are held in one lazy cache shared by the settings UI and suggestion controller. Each full scan normalizes a distinct authored property name once, while retaining its first spelling and counting case variants only once per note. This normalization map lives only for that scan. File-level cache events compare the previous key names or the distinct values of each already-requested property with the updated file. Only affected snapshots are discarded. A subsequent link-resolution event retains complete snapshots. Moving a folder or renaming a file to or from a Markdown path allows a full refresh. Attachment-only renames retain the cached counts. An ambiguous notification or incomplete startup cache can also trigger a full refresh. Connected enhanced menus are refreshed directly without scanning the entire document; with no open menu, no animation frame or Vault traversal is scheduled. Markdown file caches are traversed again only when a visible `usage`-sorted menu or the settings UI requests the data. `name` and `recent` never request this count and therefore do not traverse the Vault for ordering.

The recent store uses public Obsidian `App.loadLocalStorage()` / `App.saveLocalStorage()` with a namespaced key to keep one versioned exact-string array for the current Vault and device. Array position is the strict MRU; it is capped at 100 entries and contains no timestamps.

Reconfirmation moves only an exact matching name to the front, and the sorter ignores stale entries absent from current candidates. Read failure, an unknown version, or malformed data fails open as empty history.

A failed background MRU write retains the current in-memory order without affecting native property editing. The small array is written only after Metadata Cache confirms a successful commit and the order actually changes.

It never enters `data.json` and is not carried by Obsidian Sync. **Clear recent property history** cancels pending intents, removes the current Vault and device's in-memory history, and refreshes suggestions immediately without modifying settings, notes, or another Vault. If local-storage deletion fails, the UI warns that the old saved history may return after restart.

Property-value selection frequency uses a separate versioned local-storage map, bounded by property and exact value counts. The confirmation tracker holds short-lived intents tied to an exact file, property, and value. Frequency increases only when Metadata Cache proves that the value count grew and the property uses Selection frequency, either as its behavior or as the order of its Custom normal section.

Each new intent uses the greater exact-value count from Metadata Cache and the current pane's editor as its pre-commit baseline: `max(cacheCount, editorCount)`. If the editor content cannot be checked, only the cached count is used. This covers local additions not yet in the cache while preventing a lower count in a stale editor from becoming a false baseline. During consecutive selections, an earlier intent is corroborated by its own source pane, whose original view must still own the same file and editor; switching to a stale peer does not discard that evidence. A new selection replaces an earlier intent that has not reached its source text or cannot be checked.

Pending queues still belong to individual documents, but each cache event shares added value occurrences across all queues: each actual occurrence above a pre-commit baseline can confirm at most one intent. Competing duplicate intents are consumed too, rather than waiting to claim an unrelated later addition. Confirmation callbacks follow the original activation order across windows. This rule uses net additions visible in cache snapshots; it does not infer successful selections from additions removed before a snapshot or fully undone edits.

Values retain exact string identity, including meaningful non-ASCII edge characters. Frequency writes never enter `data.json` or Sync; persistence failure keeps the current session's counts, and clearing counts does not edit notes or custom preset configuration.

Every supported Obsidian version uses the custom General, Value order, Key suggestions, and Value suggestions tabs; all imperative controls continue to read and write `propertyOrderSettings`. The tab surface provides `tablist`/`tab`/`tabpanel`, a localized tab-list label, `aria-selected`, roving `tabindex`, Left/Right, Home/End, and focus retention after rerender.

Declarative definitions remain empty so Obsidian cannot bypass this layout. Tabs stay on one horizontally scrollable row at narrow widths; the active tab is revealed after initial layout and viewport resize, and vertical overflow is hidden. RTL scrolling permits negative `scrollLeft` values and clamps the range according to the actual layout direction.

Tab minimum height is 34px for desktop fine pointers and 44px for coarse pointers. Key suggestions keeps its three property-rule editors, **Clear recent property history**, and transient rule-test field.

Value suggestions provides a default-behavior selector and Property order in these settings. The latter orders only property chips in rule cards and the Custom property list; it does not change note-property order or value-suggestion order. Cards for six mutually exclusive behaviors are added on demand, each with a behavior selector, removable chips, and a property input. The input lazily reads Vault-discovered keys and keys in current plugin settings; local updates preserve scroll and focus. The Custom editor lives inside its own card, with property selection beside the pinned, normal, and bottom candidate editor. Clearing selection frequency affects only this device's records.

Rule cards, the Custom editor, and toggles or language choices that require a page redraw update in-memory settings and refresh their UI synchronously with the user's action, then await persistence. While a save is pending, rule cards continue to accept behavior changes and property additions against the current in-memory state. A delayed save completion does not refresh editors or inputs, preserving any later draft, caret position, and property selection. Save failures still use the shared unsaved state and Retry action. Each property-name query reads preset property names from current settings rather than retaining the snapshot from when the page opened.

Keys already in another group remain selectable and require confirmation before an atomic move. Archived value rules are shown read-only beside an explanation that they no longer control suggestions; the current grouped controls remain available below them. Narrow layouts stack add controls and collapse the Custom editor's two columns without changing stored behavior.

If settings persistence fails, the UI retains the current in-memory snapshot, shows a localized Notice and an unsaved banner with `role="alert"`, and offers Retry. A retry retains the key- or value-suggestion refresh required by the failed batch; successful persistence clears the unsaved state.

Every save rereads `data.json` and performs a three-way merge against the last persisted baseline: settings changed in the current UI win for their keys, concurrently changed external keys are retained, and future-schema unknown fields remain untouched. Behavior assignments and custom presets are merged per property name, ignoring case. For a conflicting edit to the same property rule, the local edit takes precedence. Obsidian’s `onExternalSettingsChange()` applies the same merge. When either merge changes a setting on the open tab, the page shows the merged values before the next edit. Other tabs keep their current controls. A redraw restores unsubmitted text and its selection in the same field and property. Toggling value suggestions updates the hint in place. Changing the plugin language also updates the command palette entry.

A module-level storage queue orders old-instance writes before a replacement instance loads; unloaded instances cannot start another save, so a delayed old write cannot overwrite settings already loaded and edited by the replacement.

Controllers do not retain stale settings that affect subsequent interactions: value drag reads current settings on the next pointer event; key-order changes immediately re-enhance or restore the menu without a plugin reload.

## Verification and Release Boundary

- Automated regression coverage: `tests/core/`, `tests/features/`, `tests/obsidian/`, `tests/shared/`, and `tests/app/`.
- Product boundary: [`product-requirements.md`](product-requirements.md).
- UX contract: [`ux-spec.md`](ux-spec.md).
- Automated gates, real-host matrix, and verification boundary: [`testing-strategy.md`](testing-strategy.md).
- Before release, `npm run check` must pass; it runs the official Obsidian ESLint gate, deterministic text-format contract, README and stable bilingual-document contracts, `npm run typecheck`, `npm run test:coverage`, `npm run build`, and `npm run check:release` in sequence. The final check requires a reproducible bundle and caps production `main.js` at 450,000 B. All 12 interface dictionaries are bundled offline in that single `main.js`; the build retains UTF-8 characters to avoid the size cost of non-ASCII escapes. This regression budget includes the complete dictionaries and is not an Obsidian platform limit.
- Follow Obsidian reads the host's configured interface language through `getLanguage()`; an explicit plugin language always takes precedence. The minimum supported Obsidian version is 1.12.7, while `versions.json` remains the compatibility contract for every published version.
- Production builds place `main.js`, `manifest.json`, and `styles.css` directly at the top level of `dist/`, so source-build review and the local release check use the same standard paths. `.node-version`, `package.json` `engines.node`/`packageManager`, and the runtime gate jointly pin Node.js 24.19.0 and npm 11.17.0. A repository-local release-core runtime and adjacent lock bind the shared implementation exactly. The thin adapter declares only plugin identity, style policy, and public repository, so an independent clone has no dependency on the private workspace.
- The repository-local release-core runtime (see the [lock file](../scripts/vendor/obsidian-release-core.lock.json) for its exact version and source identity) and thin adapter own one deterministic Candidate Bundle and a generated standalone workflow. An authorized stable version tag push or manual publish dispatch on that tag uses the same pipeline; manual verify mode remains read-only. CI installs locked dependencies, runs release:check once, source-verifies the Bundle, and pins its artifact ID/digest. Publication verifies the exact event, source, tag, transported bytes, and SLSA build provenance, then verifies draft downloads before immutable publication and hosted downloads afterward. Representative product acceptance is selected by change impact and reported separately. Confirmed serious product defects affecting a release block that release. Missing host/tool evidence stays unverified and is assessed by risk; it does not automatically block publication or add a separate approval step. Claim acceptance only for observed passing scope. Full host coverage is not required for every release, and CI does not automatically enforce host coverage. An independent clone needs no external orchestration.
- Read-only GitHub preflight before the first attestation and post-publication verification both inspect the immutable stable Release, hosted bytes, asset metadata digests, provenance, and remote tag. A same-tag Release is a zero-write no-op only when every identity already matches; every conflict fails before remote writes and requires a higher version. Numeric-version tag rulesets and repository-level immutable Releases remain administrator-owned external prerequisites that the workflow records and depends on but neither reads nor changes.

A claim of completed DOM-interaction and visual host acceptance requires the evidence defined by the testing strategy; Confirmed serious product defects affecting a release block that release. Missing host/tool evidence stays unverified and is assessed by risk; it does not automatically block publication or add a separate approval step. Claim acceptance only for observed passing scope; documentation-only or host-independent changes may omit hosts with a recorded reason. Capabilities explicitly listed as product non-goals are not treated as unfinished release items.

Value suggestions reuse the native snapshot lifecycle used by key suggestions. One outer native popup owns one host snapshot. Value-node synchronization uses the exact-value parser so whitespace-only values retain their nodes and native order. Plugin-created preset items are removed before native re-snapshotting so they can never become host evidence.

Grouped behavior resolution is exact-key-first with one default fallback. `none` restores the native snapshot before hiding every candidate and clearing selection while leaving the property-value editor intact.

`custom` plans pinned + normal + bottom candidates from native labels, cached vocabulary, retained presets, note counts, and device-local confirmed selection counts. Missing preset values are plugin-owned items whose activation still commits through the focused native property-value editor.

If no recognizable native popup exists, a document-owned fallback popup renders the same custom plan, shares the visible keyboard order, and is removed on focus departure, Escape, disable, window close, or unload. Large fallback lists mount a window of rows plus the active option. Scroll and keyboard navigation address the complete ordered list. Note-count invalidation schedules only documents whose current native popup actually needs note-count data; unrelated `body` child-list mutations do not trigger rescans.

Runtime planning uses only grouped settings. `PropertyValueSelectionTracker` confirms current selection-frequency updates; the retired value MRU store and legacy sorting engine are absent. Property-key MRU remains a separate supported feature.
