---
source_language: zh-CN
translation_of: ux-spec.zh-CN.md
translation_status: synced
---

# Property Order — UX specification

This document mirrors the authoritative current interaction and presentation contract for Property Order.

See also the [shared plugin interface](shared-ui.md).

## Property-value order

- Without a pointer, open value reordering from the command palette, select a source property and value, then move it up, down, to a specific position (starting at 1), to the first/last position, or to the end of another property. The position must be an integer within the current list; the current position and invalid input cannot be submitted. The command has no default shortcut and remains available when dragging or cross-property dragging is disabled.
- Dialog headings, controls, and status messages use the selected plugin language. Property keys and values keep their original spelling and use automatic text direction.
- Source and target choices come from visible, verifiable native Properties in the current Markdown pane. Before submission, Escape or Cancel closes selection without writing. During updating, closure waits for completion. The dialog closes after success or a committed change whose save scheduling failed. Refusal or failure leaves the explanation visible and disables another execution until the user checks the note, closes the dialog, and reopens the command. If the file or values change during selection, ask the user to reopen the command instead of applying the old choice. Success shares the pointer path's undo, save, and Properties-recovery feedback.
- The before/after example beside **List format after reordering** uses one shared input. Expanding it shows the production rewrite results for `preserve`, `flow`, and `block` together and explains non-text values becoming strings and comments or blank lines that flow syntax cannot retain. `preserve` remains the default.

- Clicking a pill does not start drag. Desktop mouse starts after movement threshold; desktop touch and pen start after long press.
- On mobile, long-press keeps Obsidian's native value menu and adds **Reorder** or **Reorder or move**. Selecting it visibly arms that pill; the next touch/pen movement on the same pill starts drag without another long press.
- Mobile arming is one-shot and expires after 15 seconds. Tapping elsewhere, Escape, timeout, unload, or invalidated DOM cancels it. Only an armed press suppresses default touch movement and a duplicate native menu.
- The preview retains source-pill dimensions and single-line ellipsis, then scales and clamps within its owner document's visual viewport with a visible margin.
- Scrollable hit ancestors and the originating pane scroll only while the pointer is inside their bounded edge region; each animation-frame step is capped so drag scrolling remains controlled.
- The drop indicator clearly represents the logical insertion slot, including wrapped rows and RTL inline direction. Same-property no-op, invalid cross-property, and cross-file targets never write.
- Drag start and target changes are announced to screen readers. Reduced-motion preference disables preview and indicator animation without changing drag behavior.
- While the pointer is over a confirmed non-list property in the same pane, the drop indicator stays hidden and the row uses a warning outline with a `not-allowed` cursor. Releasing there shows one localized “target is not a list property” Notice; passing over and leaving shows none.
- A native list-type-mismatch field remains draggable from its value editor after threshold, but the plugin adds no persistent grip and never displaces or covers the host warning icon; the warning icon itself keeps its native cursor and is not a drag origin. Only fine pointers with hover use `grab` / `grabbing` while the input is unfocused; focused editing and coarse pointers keep native presentation.

- After a successful write, visible Properties must stay synchronized with the editor's current state, including later undo and redo. The user should not need a second history shortcut just to make the UI catch up.
- If automatic recovery fails, a persistent Notice provides a Refresh Properties button. The button refreshes only the original pane UI and does not write values or schedule another save; reopening the note is suggested only after that retry also fails.
- The plugin never closes or reopens a note automatically.
- After a successful drag, platform undo/redo shortcuts work without first clicking the note body. The plugin restores host-lost focus to the original Markdown editor only while the user has not deliberately focused another control, pane, or window. A no-op, cancellation, rejection, conflict, or ineffective write never forces a focus change.
- Finish, cancellation, conflict, pointer cancellation, Escape, blur, file change, and component removal clean previews, indicators, live-status nodes, cursor classes, timers, and temporary listeners.
- Content conflicts show a localized message and retain the newest file without automatic overwrite or retry.

## Property-key suggestions

- Filtering a property name down to one candidate still applies hidden-key rules when the menu belongs to the editor. A generic one-item popup needs either a structural connection to that editor or an explicit control relationship.
- Enhancement reuses native menu nodes rather than rendering a look-alike replacement.
- Pinned items come first, normal items remain in the middle, bottom items come last, and hidden items do not occupy visible navigation order.
- Optional property-type grouping applies only to the normal section: Text, List, Number, Checkbox, Date, Date & time, Tags, and Automatic / unspecified. Name, Recently used, or Note count sorting still applies only inside each group. Group headings are display-only: keyboard and touch navigation skip them, and assistive technology does not treat them as candidates.
- **Recently used** applies strict MRU inside the normal section: confirmed names follow newest first and candidates absent from history use name order. Pinned, bottom, and hidden rule priority remains unchanged. History names no longer present in the menu are neither shown nor allocated a position.
- Recent order changes only after a property-name commit succeeds and Metadata Cache confirms that the name was added to the current note. Hover, keyboard navigation, cancellation, failure, and unconfirmed input never mutate MRU, so visual selection before menu closure is not itself a use.
- **Note count** sorts descending by the number of cached Markdown notes containing the property and falls back to name order for ties. It is not a click or selection count. Name and recent modes never traverse the Vault for ordering.
- Unmodified Up/Down, Home/End, and PageUp/PageDown follow the final visible candidate order; macOS/iOS also supports Ctrl+P/N. Other navigation with Shift, Alt, Meta, or Ctrl stays with the property input, so Shift+Home still selects text. Enter activates only the current visible item; an all-hidden menu submits nothing.
- After mouse hover, the next keyboard action re-establishes one selection in keyboard order.
- Escape, focus departure, menu closure, disabled enhancement, and plugin unload preserve or restore native close and input behavior.
- DOM mismatch, unreadable text, or failed host-selection synchronization leaves no partial hiding or reordering behind.

## Property-value suggestions

- Value suggestions remains independently opt-in. Unassigned properties follow one default among Native, Name, Selection frequency, Note count, and No suggestions.
- Rule cards appear on demand and include their behavior selector, property chips, and add input. Changing a card behavior moves all its keys, merging matching cards; in Recently added order, keys moved by a whole card also precede existing members of the target group. Local updates retain page position and focus; selecting the already active custom key does nothing.
- Exact property keys can be placed in one of six mutually exclusive groups: Name, Selection frequency, Note count, Native, No suggestions, or Custom candidates. Removing a key from a group makes it follow the default again.
- Each ordinary group renders configured properties as compact removable chips. Property order in these settings arranges only properties in these rule cards and the Custom property list, using Property name or Recently added to rules. It does not change note-property order or value-suggestion order.
- The Add property control accepts direct typing and autocomplete from both Vault-discovered and currently configured keys. A newly configured preset property remains in autocomplete even after leaving its group. A key already in the target group is marked unavailable for duplicate addition. A key in another group remains visible with its current group and, when selected, shows a confirmation before it moves.
- Custom candidates places the property list beside the selected property's candidate editor: the list is on the left in LTR and on the right in RTL. Narrow layouts stack these regions instead of forcing a two-column viewport.
- The custom candidate editor keeps Pinned, Normal, and Bottom sections visible together. Values can be dragged between sections; keyboard-accessible buttons provide equivalent move and up/down actions. Pinned and Bottom also accept literal manually entered candidate values.
  Long sections show 32 values per page. Use Previous, Next, or enter a page number to reach any value. Moving a focused value keeps its actions available on the destination page.
  After deleting a preset, keyboard focus stays on the next or previous candidate in the same section. An empty section returns focus to its input or sort control.
- Editing candidates, rules, or property order in these settings updates the settings and UI immediately, without waiting for saving to finish. Users can still add properties or change a rule card's behavior while a save is pending. An earlier save completing or failing must not select an older property, clear a later draft, or change its caret position.
- A manually configured value is preset vocabulary. Moving it back to Normal removes fixed placement but keeps the preset; Remove preset removes only plugin configuration. Existing note values are never deleted.
- Normal candidates can use Native, Name, Selection frequency, or Note count ordering. Pinned and Bottom retain explicit order and are not re-sorted by the normal-section mode.
- A custom preset absent from Obsidian's native popup is still shown. When a native popup exists, plugin-owned preset items join that popup; when it does not, a plugin-owned fallback popup is anchored to the active property-value editor. Both paths filter against the current query and use the final visible keyboard order.
- The fallback popup follows the editor’s text direction and aligns to its inline start when space permits. After a refresh or resize, a visible selection stays in view. Scrolling away to browse other values is preserved.
- Selecting a plugin-owned preset writes through the focused native property-value editor input path. It never writes frontmatter directly. Selection frequency increases only while the property or its Custom normal section uses that ordering and after Metadata Cache confirms the value was committed.
- No suggestions hides candidates but does not disable typing. Escape, focus departure, feature disable, window close, or plugin unload removes plugin-owned popup state and restores native state.
- Older value rules remain available in a read-only archive. A localized explanation says that equivalent settings were imported and the archived rules no longer apply. Current grouped controls remain accessible below the archive so users can configure replacements without a migration-mode switch.

## Settings UI

Native settings fields use their visible names and descriptions. Each toggle has one keyboard stop and exposes its current checked and disabled states.

- General, Value order, Key suggestions, and Value suggestions are the same four settings groups across host versions. Control values, conditional visibility, immediate application, persistence failure, and Retry behavior stay consistent.
- **Interface language** lists 12 languages under their native names, plus **Follow Obsidian** to use the host interface language; an explicit plugin language takes precedence. The complete README is available in the same 12 languages, while engineering documents remain in Simplified Chinese and English.
- Arabic makes only the Property Order settings content right-to-left. Switching to English or another supported language restores left-to-right content. Left/Right tab navigation follows the local direction; Home/End still select the first and last tabs. Changing language or closing settings leaves the language and direction of the Obsidian host settings container, other settings pages, and workspace unchanged.
- The custom four-tab UI provides `tablist`, `tab`, `tabpanel`, `aria-selected`, and roving `tabindex`. Left/Right and Home/End switch tabs; rerender, rotation, and viewport resize keep the active tab visible with sensible focus, including horizontal scrolling in RTL layouts.
- When tabs extend beyond either edge, a theme-accented arrow on that side reveals the next clipped tab. Scrolling leaves the current settings page selected. Both gutters disappear when all tabs fit.
- Tab minimum height is 34px for fine pointers and 44px for coarse pointers. The active tab combines an accent underline with a semibold label, and stable space separates the baseline from the content panel. Narrow layouts keep one horizontally scrollable row without vertical clipping.
- Every supported Obsidian version shows the same four top-level settings tabs. Key-rule editors and grouped value-suggestion controls keep the same suggestion, save, confirmation, and cleanup behavior across host versions. Moving a key between value groups must never make it appear in both groups, even briefly.
- Key suggestions provides **Clear recent property history**. It cancels pending confirmations, clears at most 100 recent names for the current Vault and device, and refreshes open suggestion menus immediately; it changes neither `data.json` nor notes. If local-storage deletion fails, the UI explains that history is cleared for this session but may return after restart.
- Key suggestions provides a non-persisted rule-test field. Entering a property name shows the first matching hidden, pinned, and bottom rules and explains the effective hidden > pinned > bottom priority. Updates are announced with `aria-live="polite"`; clearing the input restores the prompt. Rule edits refresh the current result immediately, and testing never scans the Vault.
- Key-rule and rule-test explanations occupy a full row above their controls at every panel width. The rule textarea and property-name input wrap when they no longer fit beside each other, preserving readable explanations, drafts, and keyboard order. At widths up to 480px, these fields fill their control area, value-group add controls stack vertically, and the Custom candidates key list/editor stack into one column while preserving the selected key.
- When a toggle or language choice requires rebuilding the page, the UI updates as soon as the user changes it. Save completion updates only save status, preserving later drafts, caret position, and the current property selection.
- Persistence failure presents a Notice and `role="alert"` unsaved state. After **Retry save** succeeds, the alert clears and any required suggestions refresh.

## Accessibility and accepted boundary

- Settings controls, tabs, and error states have accessible names and semantics.
- Key suggestions support keyboard navigation while retaining native host selection behavior.
- Property-value reordering has a command-palette path that does not require first focusing or dragging a pill. Pointer dragging still exposes polite live status. Dialog focus order, cancellation, submission, and real screen-reader announcements each need host/assistive-technology verification; DOM tests alone do not establish that acceptance.
- The Android release matrix covers native-menu preservation, the armed one-shot drag, property-name suggestions, rotation, narrow layout, and lifecycle. Physical-device haptics, pen differences, and vendor input stacks remain outside automated evidence.

## Writeback examples disclosure

The format selector and its guidance stay visible. “Format examples” sits directly below them. The chevron opens the before/after YAML samples. Both this card and the read-only legacy rules card keep a neutral border and a light accent tint. The chevron matches the theme-accent line beside the expanded content, which follows the reading direction. Keyboard focus is visible and touch gets a larger target. Each sample keeps its own code background and reads left to right in every locale. Examples start closed, keep their state when switching tabs in the same settings window, and close when settings are dismissed.

The two suggestion-order selectors show the explanation for the selected mode and update it immediately when another mode is chosen. The legacy-rule notice stays visible. Its read-only archive uses the same disclosure as format examples and remembers its own expansion until settings close.

Name the effect of a setting and explain what changes in the note. Keep searchable terms and literal syntax such as `tags`, `aliases`, `[a, b]` intact. Use the same labels in controls, guides and examples across supported languages.
