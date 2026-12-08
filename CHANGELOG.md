# Changelog

This changelog summarizes notable changes to Property Order. Version headings link to the
corresponding release, source tag, comparison, or candidate pull request.

## [Unreleased]

- Reduce repeated property-name normalization when scanning note counts in large vaults.

## [0.12.7]

- Keep history and selection-count actions readable beside long settings explanations, moving the action below the text when the panel is narrow. Give key-rule explanations their own row and let the fields wrap below them.
- Speed up reordering long inline and block YAML lists in Preserve format.
- Record native property-name and value suggestions after a click or keyboard selection is confirmed. Pressing a suggestion and releasing elsewhere leaves suggestion history intact. Handle a keyboard-selected key once when activation also generates a click.
- Keep property suggestions and list dragging attached to the correct Obsidian window when notes are open in pop-out windows.

## [0.12.6]

- On touchscreens, the scroll arrows for overflowing settings tabs have a 44 × 44 pixel touch target. Modified tab-navigation shortcuts stay with Obsidian.
- Protect existing note text when a reorder encounters an out-of-date pane or a changed view mode. A successful reorder remains one undoable edit.
- Reject a reorder when a property changes into a scalar document, another YAML key, or an ambiguous key. Quote a property name that YAML would otherwise interpret as a number, Boolean, or null.
- Add a first-use example, wildcard-rule preview, and recovery instructions in all supported languages.

## [0.12.5]

- Add scroll arrows for clipped settings tabs and keep the active tab visible when the settings panel resizes.
- Fit custom candidate editors and translated controls in narrow settings. Keep keyboard focus when changing candidate sorting or deleting a preset, and expose the names and current states of native settings controls.
- Keep keyboard selections in the displayed order of native suggestions. Continue hiding a property name when it is the only match in its editor's suggestion menu.
- Keep a restored property-value choice visible in the fallback list and align its popup with right-to-left editors.
- Reduce the work needed to scan and sort property suggestions when opening them in large vaults.
- Clarify recovery after a note changes or the Properties panel needs to be reopened, for both keyboard and pointer moves in all twelve languages.

## [0.12.4]

- Cancel dragging and keyboard moves when the selected property or its YAML changes, and cancel pending drags when the destination list or drag setting changes.
- Keep preset selection in the focused property editor, count only confirmed selections, and preserve exact property names containing Unicode spaces.
- Refresh open settings after a sync or save while preserving drafts and keyboard focus. Link each settings tab to its own panel.
- Page long custom candidate lists and follow a moved candidate with keyboard focus.
- Reuse property usage counts when attachments are renamed.

## [0.12.3]

- Keep suggestions and usage counts separate for property names that differ by a non-breaking or ideographic space.
- Expose the active option in short value-suggestion lists to screen readers and restore the input attributes when the list closes.
- Use the theme accent for format examples and legacy-rule details.

## [0.12.2]

### Changed

- Keep the collapsible format examples directly below the YAML writeback setting, with a lighter keyboard-accessible summary.
- Render long custom value lists in a window and reuse unaffected property usage counts when the Vault changes.

### Fixed

- Preserve the next property's comments and blank lines when converting a list to bracket format. Accept supported punctuation in plain keys and list items.
- Preserve independent suggestion rule edits and pending input across settings refreshes. Keep keyboard focus on the same candidate when moving it between groups, and restore focus after reordering a note's property values.
- Keep numeric properties intact when a saved preset is no longer a valid number, and cancel drops when a floating element covers the source or target.
- Refresh translated commands when switching languages and handle property key casing consistently in counts and type groups.

## [0.12.1]

### Changed

- Keep writeback examples expanded when switching settings tabs and collapse them when reopening settings.
- Clarify how to reorder property values on mobile when Obsidian omits the Reorder command from its long-press menu.

### Fixed

- Preserve non-breaking and ideographic spaces in plain YAML property names when reordering or moving values.

## [0.12.0]

- Use the grouped value-suggestion model for all users. Import equivalent older settings once and preserve original rules in a read-only archive; retired recent-value and wildcard rules no longer control suggestions.

- Update the development-only minimatch dependencies to 11.0.4 with reviewed legacy lint-call adaptations and installed-caller regression checks.

## [0.11.1] - 2026-11-01

- Keep an old instance's in-flight settings write ahead of a replacement plugin module's reads and writes, with independent queues for separate Vaults.

- Move a property value directly to a selected list position through the keyboard reorder dialog.
- Recheck external settings before startup migrations and preserve newer or unsupported-schema data.

## [0.11.0] - 2026-10-25

### Added

- Add a keyboard command to move property values up, down, or to another list through the existing safe editor pipeline.
- Show real before/after list-format examples, including text conversion and flow-list comment loss.

### Fixed

- Bind edits and recovery to the original file object and path before finalizing.

### Changed

- Separate interaction, reconciliation, and recovery notices; synchronize all 12 guides and bilingual contracts.
- Clarify in all twelve interface languages that disabling pointer dragging keeps keyboard reordering available and that list-format settings apply to both paths.

## [0.10.2] - 2026-10-24

- Preserve external settings changes when a local save is queued, and keep later local edits during an in-flight save.
- Count fallback value candidates only after an actual activation and Metadata Cache confirmation, preserving click, Enter and Tab behavior.
- Preserve property-name recent-use order across interleaved windows and consume confirmed intents before callbacks.
- Clarify YAML scalar type changes, list-format comment loss and mobile long-press menu requirements in all twelve README languages.
- Update development and test dependencies to resolve the current dependency audit findings.

## [0.10.1] - 2026-10-21

- Refuse unsupported YAML root forms before property-value drag or writeback, preserving nested properties and the note body.
- Add localized guide and issue links, follow host cursor preferences, and improve compact settings actions on touch screens.

## [0.10.0] - 2026-10-19

### Added

- Provide complete UI and README translations for English, Simplified Chinese, Traditional
  Chinese, German, French, Spanish, Brazilian Portuguese, Russian, Japanese, Korean,
  Vietnamese, and Arabic. Use one language catalog for settings and README navigation, recognize regional
  host language variants, and check all translation keys, placeholders, sections, and links.
- Apply right-to-left direction to Arabic plugin settings, including tab navigation, without
  changing the surrounding Obsidian interface.

### Fixed

- Keep inline comments separated from empty list items when converting them to text, including
  cross-property moves and one-item-per-line output, so the resulting YAML remains valid.
- Preserve text-editing shortcuts such as Shift+Home while a suggestion menu is open.
- Restore the exact native order and selected node for whitespace-only value candidates after
  native menu updates and disabling enhancement.
- Confirm consecutive list-value selections after a combined Metadata Cache update. Share each
  added occurrence across window queues to prevent duplicate counts, preserve activation order,
  and check the original editor when switching to a stale peer before cache confirmation.
- Refresh settings immediately when a toggle or language changes, so delayed save results keep
  later drafts, focus, and selection. Continue applying rule-card changes while saves are pending.
- Keep special characters and placeholder-like text in property names literal in confirmation
  prompts and remove-button accessibility labels.

### Changed

- Explain settings-only property order, value sorting, unsaved changes, and legacy rules in
  clearer language. Preserve the original rule text alongside localized explanations.
- Align the paired engineering documents with current behavior and split dense testing guidance
  into readable paragraphs. Bundle multilingual text as UTF-8 and budget for all offline locales.

## [0.9.2] - 2026-10-18

### Fixed

- Own Obsidian's keyboard scope while a property-name suggestion menu is active so native
  navigation cannot skip visible candidates or submit a stale selection. Release the scope on
  editor or window blur, disable, and unload; background refreshes cannot acquire it.

## [0.9.1] - 2026-10-18

### Fixed

- Reject multi-line scalar values during cross-property drag validation so a concurrent edit
  cannot move a truncated value or leave invalid YAML. Preserve source comments and blank lines
  when moving the last item out of a block list with one-item-per-line formatting.
- Keep drag pointer events and suggestion keyboard shortcuts in their own window. Background
  suggestion refreshes no longer take over the active window's keyboard scope.
- Prevent stale preset candidates from submitting to a property after focus or its query changes.
- Refresh open property-type headings after language changes, preserve custom preset selection
  within the same editor and query, and synchronize screen-reader selection state with the
  visible candidate.
- Keep delayed settings saves from replacing newer drafts, changing the selected property, or
  stealing focus. Read newly configured preset property names in autocomplete immediately and
  apply Recently added order consistently when moving a whole rule card.
- Keep the active settings tab visible in narrow right-to-left layouts.

### Changed

- Explain drag formats, suggestion controls, saved selection counts, and recovery actions in
  plain English, Simplified Chinese, and Traditional Chinese. Add a practical custom-preset
  example and align the paired documentation with the current four-tab settings interface.
- Pin the patched `source-map-js` development dependency to 1.2.2.

## [0.9.0] - 2026-10-02

### Added

- Add optional Obsidian property-type grouping for native property-name suggestions while keeping
  existing name, recent-use, or note-count sorting inside each group and preserving pinned,
  hidden, and bottom rule precedence.

### Changed

- Gate the 10,000-note suggestion-usage microbenchmark in CI with broad p95 regression budgets,
  deterministic one-read-per-note scan assertions, and richer cached frontmatter fixtures.
- Align English and Simplified Chinese documentation and describe user-facing behavior in clearer
  language.

### Fixed

- Expose the optional property-type grouping control in the real four-tab Key suggestions settings
  page and refresh open property-name menus when the setting changes.
- Render property-type headings as separate non-candidate rows so their visual area cannot activate
  the first suggestion in a group, while preserving native candidate indexes and keyboard order.
- Keep open grouped property-name menus up to date when Obsidian property types change, and treat
  unsupported type names as unspecified even when they match JavaScript object properties.

## [0.8.2] - 2026-10-01

### Fixed

- Keep custom property-value suggestion popups inside the visible window, opening above the
  editor when needed and following scrolling, resizing, and visual viewport changes.

### Changed

- Update development dependencies and pin patched transitive dependencies.
- Align contribution and testing documentation with enforced coverage thresholds and the
  release publisher's actual trust boundary.
- Measure high-cardinality property-value vocabulary and cache invalidation rescans alongside
  the property-name usage benchmark.

## [0.8.1] - 2026-09-27

### Fixed

- Kept Value suggestions controls bound to the current settings snapshot after each save, so
  consecutive default-behavior edits and changes after rule-card saves persist correctly.
- Preserved exact native property-value candidate identity, including meaningful leading and
  trailing whitespace, through ordering, node mapping, keyboard navigation and activation,
  candidate commit, and confirmed selection tracking without changing property-name normalization.
- Refreshed plugin-owned custom fallback candidates after metadata changes even when the current
  query has no matches, while preserving an exact selected value only within the same
  editor/property/query context, safely selecting a remaining candidate when needed, and keeping
  Escape or focus-loss closures inactive until a new input/focus session starts. Scope-owned
  Escape now closes that session before the native forwarded Escape can be consumed, while
  internal focus transfers within one value editor preserve the session and exact selection.

## [0.8.0] - 2026-09-27

### Added

- Added device-local confirmed selection-frequency ordering for property-value candidates.
- Added six mutually exclusive per-property value-suggestion behaviors: name, selection frequency,
  note count, native order, no suggestions, and custom candidates.
- Added a grouped Value suggestions UI with searchable/manual key addition, property chips,
  name/recently-added settings display order, confirmed cross-group moves, and a three-section
  custom candidate editor.
- Added custom preset vocabulary with pinned, normal, and bottom sections. Explicit preset values
  remain selectable even when no note currently contains them, including through a guarded
  plugin-owned fallback popup when no native value popup exists.

### Changed

- Organize value-suggestion rules into on-demand cards with behavior selectors, property chips,
  inline add controls, and an embedded custom editor. Local updates retain scroll and focus.
- Migrated value-suggestion settings to schema 6 with loss-aware legacy handling. Exact rules that
  can be translated without changing meaning are migrated; ambiguous legacy recent, wildcard,
  pinned, bottom, or hidden rules remain preserved until explicit migration confirmation.
- Custom preset selection continues through the active Obsidian property-value editor instead of
  writing frontmatter directly; selection frequency advances only after Metadata Cache confirms
  the commit.

### Fixed

- Stop preset clicks from reaching native popup delegates and committing a second value.
- Bound property-value keyboard handling to the active Obsidian scope and support contenteditable
  list inputs so preset commits cannot activate a different native suggestion.
- Removed custom fallback popups when their property editor is detached and reported failures to persist selection-count clearing.

- Preserved Unicode edge characters when validating property pills, converting quoted scalars to
  flow lists, tracking recent values, and reading cached property-value vocabulary.
- Tightened property-value confirmation to exact values and refreshed reused suggestion popups
  when property focus changes.
- Kept drag auto-scroll inside the active pane geometry and removed deferred cursor-cleanup frames.
- Prevented plugin-generated preset commit key events from re-entering the suggestion keyboard
  bridge.

## [0.7.0] candidate - 2026-09-25

### Added

- Added per-property `none` behavior for native property-value suggestions while retaining manual
  value input.
- Added RTL-aware drag targeting and wrapped-row indicators, bounded edge auto-scroll, reduced-motion
  drag presentation, and polite drag-status announcements.

### Changed

- Bounded suggestion wildcard matching and confirmed recent-value tracking so wildcard work stays
  limited and recent history advances only after Metadata Cache confirms the selected value.
- Limited property-value suggestion refreshes to related popup mutations and active usage-sorted
  popups instead of rescanning for unrelated DOM or metadata changes.

### Fixed

- Preserved YAML-significant spaces and tabs without stripping unrelated Unicode whitespace during
  supported frontmatter rewrites.
- Cleared candidate selection state when a per-property rule suppresses value suggestions and
  strengthened drag presentation cleanup on cancellation.

## [0.6.0] - 2026-09-12

### Added

- Added opt-in ordering and filtering for Obsidian's native property-value suggestions, including
  native, name, confirmed-recent-use, and note-count modes plus per-property pinned, bottom, hidden,
  and sort-override rules.

### Changed

- Renamed the visible Value drag and property-name suggestion tabs to Value order and Key
  suggestions, and added a separate Value suggestions tab to distinguish the three ordering scopes.

### Fixed

- Preserved native value suggestion order and keyboard selection across refreshes,
  refreshed note-count ordering after metadata changes, and kept context menus untouched.
- Shared native menu snapshots between key and value suggestions and restored nested popups once.
- Updated release-core to 3.0.2 for bounded GitHub read retries and verified draft resumption.

## [0.5.3] - 2026-09-05

### Fixed

- Kept touch events inside an explicitly armed value reorder gesture so mobile host navigation
  cannot take over the drag, while preserving ordinary scrolling and native value menus.

### Changed

- Migrated release handoff to the single Candidate Bundle v3 contract backed by release-core 2.0,
  with source-candidate and transport-candidate verification kept as separate claims.
- Replaced repository-specific Vault setup and acceptance commands with declarative fixtures and
  scenario declarations consumed by the shared materializer on desktop and Android emulators.
- Aligned CI bootstrap ordering with the repository-owned Node and npm runtime contract.

## [0.5.2] - 2026-08-28

### Added

- Added current Community Directory desktop screenshots and refreshed the settings image.

### Changed

- Clarified the privacy disclosure for Markdown note-count ordering and aligned public
  documentation with the current settings, release, and acceptance contracts.
- Defined the desktop-plus-Android-emulator matrix as the shared mobile release gate while keeping
  physical Android as optional enhanced evidence.
- Reduced routine dependency-update noise and strengthened version checks for untagged release
  candidates.

## [0.5.1] - 2026-08-25

### Fixed

- Treated only column-zero `---` or `...` lines as frontmatter boundaries, so indented YAML
  content cannot truncate duplicate-key validation or frontmatter reordering.
- Distinguished unchanged ownership aborts from exact editor changes whose persistence could not
  be scheduled.
- Preserved the cross-property drag preference while the parent value-drag feature is disabled.
- Excluded suggestions hidden by ancestors or computed display and visibility styles from keyboard
  navigation.
- Merged concurrent external settings changes before saving instead of overwriting unrelated keys.
- Reloaded externally changed settings and serialized storage access across plugin replacement.
- Scoped geometry fallback lookup to the originating pane.
- Restored tabbed settings navigation and made the active page clearly distinguishable across
  supported Obsidian settings surfaces.

### Changed

- Clarified that the automatic interface language follows Obsidian.
- Limited character-data observation to active property-name suggestion menus.
- Aligned release tooling, runtime pins, formatting checks, and bilingual release documentation.

## [0.5.0] - 2026-08-03

### Added

- Added read-only release preflight checks and release-rule diagnostics.
- Added exact GitHub artifact provenance checks and a production bundle-size budget.

### Fixed

- Aligned rendered wiki-link pills by host link target.
- Hardened release source identity, candidate handoff, Release-state parsing, and hosted-asset
  verification.

## [0.4.1] - 2026-07-31

### Fixed

- Published immutable Releases directly instead of relying on a mutable draft transition.

## [0.4.0] - 2026-07-31

### Added

- Added recent-use and note-count ordering for property-name suggestions.

## [0.3.1] - 2026-07-31

### Added

- Added declarative settings compatibility and guarded cross-property drag behavior.

### Fixed

- Made property-value drag commits atomic and synchronized delayed undo behavior.
- Hardened writeback verification, plugin lifecycle cleanup, and release safety.

## [0.3.0] - 2026-07-26

### Added

- Enabled cross-property drag by default.

### Changed

- Centralized suggestion visibility and expanded repository quality gates.

## [0.2.1] - 2026-07-26

### Changed

- Aligned DOM creation with Obsidian APIs and refreshed current documentation.

## [0.2.0] - 2026-07-26

### Added

- Added menu-armed mobile value drag.

### Fixed

- Preserved editor state during property drag.

### Changed

- Added the Obsidian lint gate and standardized release artifacts.

## [0.1.1] - 2026-07-23

### Fixed

- Addressed Obsidian community review findings.

## [0.1.0] - 2026-07-23

### Added

- Established the initial Property Order release baseline.

[Unreleased]: https://github.com/ZHYX91/obsidian-property-order/compare/0.12.7...HEAD
[0.12.7]: https://github.com/ZHYX91/obsidian-property-order/compare/0.12.6...0.12.7
[0.12.6]: https://github.com/ZHYX91/obsidian-property-order/compare/0.12.5...0.12.6
[0.12.5]: https://github.com/ZHYX91/obsidian-property-order/compare/0.12.4...0.12.5
[0.12.4]: https://github.com/ZHYX91/obsidian-property-order/compare/0.12.3...0.12.4
[0.12.3]: https://github.com/ZHYX91/obsidian-property-order/compare/0.12.2...0.12.3
[0.12.2]: https://github.com/ZHYX91/obsidian-property-order/compare/0.12.1...0.12.2
[0.12.1]: https://github.com/ZHYX91/obsidian-property-order/compare/0.12.0...0.12.1
[0.12.0]: https://github.com/ZHYX91/obsidian-property-order/compare/0.11.1...0.12.0
[0.11.1]: https://github.com/ZHYX91/obsidian-property-order/compare/0.11.0...0.11.1
[0.11.0]: https://github.com/ZHYX91/obsidian-property-order/compare/0.10.2...0.11.0
[0.10.2]: https://github.com/ZHYX91/obsidian-property-order/compare/0.10.1...0.10.2
[0.10.1]: https://github.com/ZHYX91/obsidian-property-order/compare/0.10.0...0.10.1
[0.10.0]: https://github.com/ZHYX91/obsidian-property-order/compare/0.9.2...0.10.0
[0.9.2]: https://github.com/ZHYX91/obsidian-property-order/compare/0.9.1...0.9.2
[0.9.1]: https://github.com/ZHYX91/obsidian-property-order/compare/0.9.0...0.9.1
[0.9.0]: https://github.com/ZHYX91/obsidian-property-order/releases/tag/0.9.0
[0.8.2]: https://github.com/ZHYX91/obsidian-property-order/releases/tag/0.8.2
[0.8.1]: https://github.com/ZHYX91/obsidian-property-order/releases/tag/0.8.1
[0.8.0]: https://github.com/ZHYX91/obsidian-property-order/releases/tag/0.8.0
[0.7.0]: https://github.com/ZHYX91/obsidian-property-order/pull/15
[0.6.0]: https://github.com/ZHYX91/obsidian-property-order/releases/tag/0.6.0
[0.5.3]: https://github.com/ZHYX91/obsidian-property-order/releases/tag/0.5.3
[0.5.2]: https://github.com/ZHYX91/obsidian-property-order/releases/tag/0.5.2
[0.5.1]: https://github.com/ZHYX91/obsidian-property-order/releases/tag/0.5.1
[0.5.0]: https://github.com/ZHYX91/obsidian-property-order/releases/tag/0.5.0
[0.4.1]: https://github.com/ZHYX91/obsidian-property-order/releases/tag/0.4.1
[0.4.0]: https://github.com/ZHYX91/obsidian-property-order/tree/0.4.0
[0.3.1]: https://github.com/ZHYX91/obsidian-property-order/releases/tag/0.3.1
[0.3.0]: https://github.com/ZHYX91/obsidian-property-order/releases/tag/0.3.0
[0.2.1]: https://github.com/ZHYX91/obsidian-property-order/releases/tag/0.2.1
[0.2.0]: https://github.com/ZHYX91/obsidian-property-order/releases/tag/0.2.0
[0.1.1]: https://github.com/ZHYX91/obsidian-property-order/releases/tag/0.1.1
[0.1.0]: https://github.com/ZHYX91/obsidian-property-order/releases/tag/0.1.0
