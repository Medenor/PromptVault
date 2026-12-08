<!-- SPDX-License-Identifier: MPL-2.0 -->

# Tasks: Library as a List with a Reading Pane, and a URL per Prompt

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md), [agreed mockup](mockup/library-reading-pane.html)

**Tests**: Included. Constitution Principle II requires tests alongside the code and keeps both 85% coverage gates.

**Conventions**: Every new file starts with the MPL 2.0 header. New UI strings go through typed `t()` keys in `src/web/static/locales/{en,fr,es,de}.json`. No `innerHTML` with user content. Run Vitest with `npm run test:unit`, pytest with `python3 -m pytest`, Playwright through the projects in `playwright.config.ts`.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: the user story from spec.md (US1 to US6)

---

## Phase 1: Setup

**Purpose**: Shared types and scaffolding used by every story.

- [x] T001 Add the `PromptAddress`, `SelectionState`, `PaneState` and history-entry types from data-model.md to `src/web/static/ts/types/library-selection.ts`, and `owner_name?: string` to the single-prompt response type in `src/web/static/ts/types/api/responses.ts`
- [x] T002 [P] Add all new translation keys (rows, pane header and menu, "Fill in placeholders" panel, nothing-selected, not-found, skill summary, Back bar, filters toolbar, keyboard help lines, "Move to Trash") in English to `src/web/static/locales/en.json`, with the same keys in `fr.json`, `es.json` and `de.json` (translated, not English copies). English UI text keeps the existing US spelling ("Favorites", "favorite"), whatever the spec prose uses

---

## Phase 2: Foundational

**Purpose**: Addresses, the return-path allow-list and the selection controller. No visible change yet; the card grid still renders.

**⚠️ No user story work starts before this phase is done.**

- [x] T003 [P] Write the shared allow-list case table (valid view and prompt paths; rejects `//evil.example`, `/\evil.example`, `%2F%2Fevil.example`, `javascript:alert(1)`, `/admin/users`, `/prompts/0`, `/prompts/01`, `/prompts/1?x`, `/prompts/1#x`, `/prompts/../admin`, 19-digit ids, empty) as JSON in `tests/fixtures/return_paths.json`
- [x] T004 [P] Implement `is_safe_return_path(raw: str) -> bool` and `return_path_or_root(raw: str | None) -> str` per contracts/routes-and-api.md §2 in new `src/web/return_path.py`, with tests driven by `tests/fixtures/return_paths.json` in `tests/unit/test_return_path.py`
- [x] T005 [P] Implement `safeReturnPath(raw: string | null): string` with the same rules in new `src/web/static/ts/utils/return-path.ts`, with Vitest cases loaded from `tests/fixtures/return_paths.json` in `src/web/static/ts/utils/__tests__/return-path.test.ts`
- [x] T006 Add the three page routes `/prompts/{ref}`, `/favorites/prompts/{ref}`, `/shared/prompts/{ref}` (`ref: str`) in `src/web/app.py`, calling `_library_page(request, view, selected_ref=ref)`; extend `_library_page` to pass `selected_ref` (capped at 64 characters, else `""`) to the template, to redirect `/shared/prompts/{ref}` to `/prompts/{ref}` in anonymous mode, and to append `?next=<path>` to the sign-in redirect when `is_safe_return_path` accepts the request path
- [x] T007 Render `data-selected-ref="{{ selected_ref }}"` on `<main id="main-content">` in `src/web/templates/index.html` (empty when absent)
- [x] T008 [P] Route tests in `tests/integration/test_prompt_addresses.py`: status 200 and identical bodies (after removing the `data-selected-ref` value) for an owned prompt, an unknown id, a prompt owned by another user without a grant, a trashed prompt, `abc` and a 70-character ref, in each of the three views; anonymous-mode redirect of `/shared/prompts/{ref}`; signed-out redirect carries `next` only for allowed paths
- [x] T009 Implement `src/web/static/ts/app/library-selection.ts`: `parseAddress(pathname)`, `buildAddress(view, ref)`, `readInitialSelection()` (from `data-selected-ref`), `selectByPointer(ref)` (pushState), `selectByKeyboard(ref)` (replaceState), `clearSelection()` (replaceState to the view address), `syncSelectionFromLocation()`, and a subscribe API for the list and pane; state entries are `{ pv: 'selection', ref }`
- [x] T010 Change the `popstate` listener in `src/web/static/ts/app/index.ts` to close the version history modal, else the editor, else call `syncSelectionFromLocation()`
- [x] T011 [P] Vitest for the controller in `src/web/static/ts/app/__tests__/library-selection.test.ts`: parse and build for all views, invalid refs, push versus replace per trigger (contracts/ui-behaviour.md, History table), popstate with the editor open, with version history open, and with neither

**Checkpoint**: Addresses load the library, the server never reveals whether a prompt exists, and the controller is tested.

---

## Phase 3: User Story 1 — Scan the list and read a prompt in full (P1) 🎯 MVP

**Goal**: Rows replace cards; selecting a row shows the full prompt in the pane with inline placeholders, Copy and the actions menu.

**Independent Test**: At 1440 px with ~30 prompts, select several rows; each shows full content, metadata and actions; Copy with and without placeholders matches today's clipboard result (quickstart scenarios 1, 2, 14, 15).

### Tests for User Story 1

- [x] T012 [P] [US1] Vitest for rows in `src/web/static/ts/app/__tests__/list-row.test.ts`: title, star only when favourite, date formats (today, day and month, with year), category omitted when empty, three tags plus `+N`, skill marker first, `href` per view, `aria-current` on the open row, search snippet line only when `match_context` is present, XSS payloads rendered as text
- [x] T013 [P] [US1] Vitest for the pane in `src/web/static/ts/app/__tests__/reading-pane.test.ts`: every pane state from data-model.md, metadata line with and without `owner_name`, permission table from contracts/routes-and-api.md §5, placeholder fields (one per distinct token), live preview marks (open versus filled), Copy text equals `substitutePlaceholders`, fields reset on selection change, a late response for an earlier selection is dropped, a 404 from a pane action (favourite toggle, Copy+Version, edit save) switches the pane to not-found
- [x] T014 [P] [US1] Pytest in `tests/integration/test_prompt_owner_name.py`: `owner_name` is the display name, else username, for the owner and for a grantee; absent with `AUTH_ENABLED=false`

### Implementation for User Story 1

- [x] T015 [US1] Add `owner_name` (authenticated mode only, display name else username) to the single-prompt dict built in `src/web/routers/prompts_shared.py` and make sure `get_with_relationships` in `src/db/repositories/prompt_repository.py` loads the owner
- [x] T016 [US1] Implement `createListRow(item, view, isOpen)` and `createSkillRow(item, isOpen)` in new `src/web/static/ts/app/list-row.ts` per data-model.md "List row view model" and the mockup frame 1 (two lines, 44 px checkbox hit area below `lg`, open row tint and outline, ticked row filled checkbox only); reuse the type badge from `src/web/static/ts/skills/skill-card.ts`
- [x] T017 [US1] Switch `renderPrompts` in `src/web/static/ts/app/prompt-list.ts` and the container in `src/web/templates/macros/index_prompt_list.html` from the card grid to a `<ul>` of rows; after every render and after `loadMorePrompts`, mark the row matching the current selection (FR-005)
- [x] T018 [US1] Implement `src/web/static/ts/app/reading-pane.ts`: states (nothing-selected, loading, ready, not-found, offline-not-found), `paneToken` plus `AbortController` guard (research R5), pinned header with favourite toggle, Copy and "…" menu gated by `permission`, metadata line, placeholder panel and preview built with DOM nodes and `textContent` (research R7)
- [x] T019 [US1] Add the pane container next to the list in `src/web/templates/index.html` (`<section aria-label>` with a heading), with the two-column layout from `lg` per contracts/ui-behaviour.md and the pane's content column capped at 760 px and centred (FR-047), in `src/web/static/css/tailwind-globals.css` only where a utility does not exist
- [x] T020 [US1] Wire Copy and Copy+Version in the pane to the existing clipboard path in `src/web/static/ts/app/prompt-crud.ts`: Copy uses the pane's field values; Copy+Version fetches `/copy-with-version` and substitutes the pane's current field values instead of opening `openPlaceholderForm`; remove `openPlaceholderForm` and its test if no caller remains
- [x] T021 [US1] Wire Edit, History, Share and Move to Trash from the pane menu to the existing handlers (rename `setPromptElementHandlers` to `setItemActionHandlers`) in `src/web/static/ts/app/index.ts`; refresh the pane and its row after an edit save, a Copy+Version or a favourite toggle; after Move to Trash, call `clearSelection()` (FR-012); when any pane action gets a 404 (the prompt was deleted or unshared elsewhere), drop it from `promptCache`, remove its row and show the not-found state (spec Edge cases)
- [x] T022 [US1] Connect row clicks to `selectByPointer` and the pane to the controller's subscription in `src/web/static/ts/app/index.ts`; keep row checkbox clicks out of selection (FR-003); bulk delete of the open prompt clears the selection in `src/web/static/ts/app/bulk-actions.ts`
- [x] T022a [US1] Move `#bulk-actions-toolbar` into the list column so it replaces the list header (title, count, Select all, Type) while any row is ticked and gives it back when none is, per contracts/ui-behaviour.md (List), in `src/web/templates/index.html` and `src/web/static/ts/app/bulk-actions.ts`; cover it in `src/web/static/ts/app/__tests__/bulk-actions.header.test.ts`
- [x] T023 [US1] Delete `src/web/static/ts/app/prompt-card.ts`, the grid card in `src/web/static/ts/skills/skill-card.ts`, "Read more" and their tests (`prompt-card.test.ts`, `prompt-card.skill.test.ts`), moving still-relevant cases to `list-row.test.ts`; update `prompt-list.xss.test.ts`, `prompt-list.query-ownership.test.ts` and `prompt-list.results-info.test.ts` to the row markup
- [x] T024 [US1] Update card-based e2e and smoke specs to rows and the pane: `tests/e2e/prompt-placeholders.spec.ts` (inline fields instead of the dialog), `tests/e2e/library-views.spec.ts`, `tests/smoke/prompt-management.spec.ts`, `tests/e2e/mobile-modals.spec.ts`

**Checkpoint**: The library is a list and a pane at desktop width; MVP usable.

---

## Phase 4: User Story 2 — Link to a prompt and keep the selection (P1)

**Goal**: Addresses, reload, Back/Forward and the sign-in return work end to end.

**Independent Test**: Quickstart scenarios 3 to 7.

### Tests for User Story 2

- [x] T025 [P] [US2] Playwright in new `tests/e2e/library-reading-pane.spec.ts` (US2 block): click A, B, C then Back, Back, Forward; reload keeps C; deep link to an item on page 3 shows it with no row highlighted until Load More reaches it; `/favorites/prompts/{id}` in a new page; not-found for unknown, forbidden, trashed and `abc`
- [x] T026 [P] [US2] Playwright sign-in return in `tests/e2e/library-reading-pane.spec.ts` (US2 block): signed out, open a prompt address, sign in, land on it; same through the two-factor step; `next=//example.com` and `next=/admin/users` land on `/`

### Implementation for User Story 2

- [x] T027 [US2] On start, call `readInitialSelection()` and load the pane for it in `src/web/static/ts/app/index.ts`, before or alongside the first list load, so a deep link works when the row is not in page 1 (FR-016)
- [x] T028 [US2] Read `next` on the sign-in page and route every post-sign-in redirect through `safeReturnPath` in `src/web/static/ts/auth.ts` (password login, two-factor step, enforced enrolment, registration); keep `redirectIfAuthenticated` honouring `next` too
- [x] T029 [US2] Pass `next=<location.pathname>` (only when `safeReturnPath` accepts it) on client redirects to sign-in in `src/web/static/ts/utils/api.ts`, `src/web/static/ts/app/index.ts`, `src/web/static/ts/utils/auth-nav.ts` and `src/web/static/ts/utils/secondary-nav.ts`
- [x] T030 [US2] Treat a `ref` whose API response is a skill as not found in `src/web/static/ts/app/reading-pane.ts` (contracts/routes-and-api.md §4)

**Checkpoint**: Prompts are linkable, bookmarkable and survive reloads and history.

---

## Phase 5: User Story 3 — Browse and copy with the keyboard only (P2)

**Goal**: Up/Down/Home/End, Enter, Escape, visible focus and announcements.

**Independent Test**: Quickstart scenarios 8 and 9.

### Tests for User Story 3

- [x] T031 [P] [US3] Vitest for row keyboard handling in `src/web/static/ts/app/__tests__/keyboard-nav.rows.test.ts`: roving `tabindex`, Up/Down/Home/End, Enter on prompt versus skill rows, type-ahead focusing links, announcement text, 120 ms settle before the pane fetch
- [x] T032 [P] [US3] Playwright keyboard-only flow in `tests/e2e/library-reading-pane.spec.ts` (US3 block): Tab to the list, Down ×3, Enter, fill a field, Copy, Escape back to the row; held Down over 20 rows ends on the last row's content; Back after a keyboard browse leaves in one step

### Implementation for User Story 3

- [x] T033 [US3] Implement roving `tabindex`, Up/Down/Home/End (calling `selectByKeyboard`), Enter and type-ahead on row links in `src/web/static/ts/app/keyboard-nav.ts`; Enter pushes a history entry only when the address differs from the current one, so Enter after Up/Down adds no duplicate entry (contracts/ui-behaviour.md, History)
- [x] T034 [US3] Enter moves focus to the pane heading, Escape (no menu or dialog open) returns focus to the open row, in `src/web/static/ts/app/reading-pane.ts`
- [x] T035 [US3] Announce the selected title through `#keyboard-navigation-announcer` on every selection change in `src/web/static/ts/app/library-selection.ts`, and add the new keys to the shortcut help lists in `src/web/static/ts/app/index.ts` and `src/web/static/ts/global-shortcuts.ts`
- [x] T036 [US3] Give rows, the pane header buttons, menu items and placeholder fields the 3 px Focus Blue outline in both themes, in `src/web/static/ts/app/list-row.ts` and `src/web/static/ts/app/reading-pane.ts`

**Checkpoint**: Full keyboard path with visible focus.

---

## Phase 6: User Story 4 — Use the library on a phone (P2)

**Goal**: Below 1024 px, full-width list, full-screen prompt with Back, pinned Copy, no horizontal scroll; filter layout per breakpoint.

**Independent Test**: Quickstart scenarios 11 and 12.

### Tests for User Story 4

- [x] T037 [P] [US4] Playwright at 390 × 844 in `tests/e2e/library-reading-pane.spec.ts` (US4 block): list, open, Copy, on-screen Back and browser Back restore scroll; direct prompt address opens full screen and Back reaches the list; `scrollWidth <= innerWidth` for list, pane, not-found and a prompt with a 300-character unbroken token; resize 1280 ↔ 390 keeps the selection
- [x] T038 [P] [US4] Update mobile e2e specs to rows and the full-screen pane: `tests/e2e/mobile-touch-targets.spec.ts`, `mobile-keyboard.spec.ts`, `mobile-aria-audit.spec.ts`, `mobile-filters.spec.ts`, `mobile-performance.spec.ts`, `gestures-swipe.spec.ts`, `gestures-a11y.spec.ts`

### Implementation for User Story 4

- [x] T039 [US4] Below `lg`, show the pane full screen with its own Back bar (Back to the view title, favourite, "…") and Copy pinned at the bottom; hide the shell header while it is open; Back bar buttons, header buttons and Copy at least 44 × 44 px (FR-032); save `scrollY` before opening and restore it on close, in `src/web/static/ts/app/reading-pane.ts` and `src/web/templates/index.html`
- [x] T040 [US4] Back bar behaviour per contracts/ui-behaviour.md (history.back when the previous entry is this page's list, else `clearSelection()`), returning focus to the originating row, in `src/web/static/ts/app/library-selection.ts`
- [x] T041 [US4] Change the filter sidebar from `md:block` to `xl:block` in `src/web/templates/macros/index_sidebar.html`; keep today's Filters sheet below `lg` in `src/web/templates/macros/index_mobile_drawer.html`
- [x] T042 [US4] Implement the `lg`–`xl` filters toolbar (Category and Tags disclosures hosting the existing `-mobile` lists, Type select, and the search field: move the single `#search-input` between the sidebar and the toolbar on breakpoint change with `matchMedia`, so there is never a duplicate id or a second input to keep in sync) in new `src/web/static/ts/app/filters-toolbar.ts` and its markup in `src/web/templates/macros/index_prompt_list.html`, with Escape and outside-click closing and focus return
- [x] T043 [US4] Reattach swipe-left (Move to Trash confirmation) and swipe-right (Edit) to rows below `lg` and keep pull-to-refresh on the list, in `src/web/static/ts/app/index.ts` using `src/web/static/ts/gestures.ts`
- [x] T044 [US4] Wrap long titles, tags and unbroken content (`overflow-wrap: anywhere`) in the pane and truncate row titles, in `src/web/static/ts/app/reading-pane.ts` and `src/web/static/ts/app/list-row.ts`

**Checkpoint**: Phone flow matches mockup frame 4.

---

## Phase 7: User Story 5 — Clear empty and not-found states (P3)

**Goal**: Empty library, no results, nothing selected and not found, as in mockup frame 2.

**Independent Test**: Quickstart scenario 4 plus a fresh account and a no-match search.

- [x] T045 [P] [US5] Vitest for list states in `src/web/static/ts/app/__tests__/prompt-list.states.test.ts`: empty library per view (existing `view_empty` copy), no-results naming the active search, category and tag with Clear filters
- [x] T046 [US5] Render the no-results state with the active filters named and a Clear filters button in `src/web/static/ts/app/prompt-list.ts`; keep the per-view empty copy from `src/web/templates/index.html`; in the Library view only, add a gray "New prompt" action that triggers the existing New Prompt flow (Favorites, Shared with me and Skills keep their own guidance text)
- [x] T047 [US5] Finish the nothing-selected and not-found pane states (icon, heading, copy, "Back to the library" calling `clearSelection()`) in `src/web/static/ts/app/reading-pane.ts`
- [x] T048 [US5] Offline fallback: when a navigation to a prompt address fails and is not cached, answer with the cached view page in `src/web/static/ts/sw.ts`; the pane shows offline-not-found with the offline banner; test in `tests/e2e/offline-cache.spec.ts`

---

## Phase 8: User Story 6 — Skills in the same list (P3)

**Goal**: Skill rows with a marker; click opens today's skill view; keyboard selection shows the summary.

**Independent Test**: Quickstart scenario 13.

- [x] T049 [P] [US6] Playwright skills block in `tests/e2e/library-reading-pane.spec.ts` and updates to `tests/e2e/skills.spec.ts`: skill rows carry the marker in Library, Favorites and Skills (skills cannot be shared, so Shared with me never lists one); click opens the skill view and closing returns with the previous selection; arrowing onto a skill shows the summary and Enter opens it
- [x] T050 [US6] Implement the skill summary pane state (name, description, category, tags, file count, updated date, Open skill, the #155 note) in `src/web/static/ts/app/reading-pane.ts`
- [x] T051 [US6] Wire skill row activation to `openSkillDetail` from `src/web/static/ts/skills/skill-detail.ts` without touching the selection or the address, and restore focus to the row on close, in `src/web/static/ts/app/index.ts`

---

## Phase 9: Polish & Cross-Cutting

- [x] T052 [P] Axe suite for the list, pane and every state in light and dark at 1440 and 390 px in new `tests/accessibility/library-reading-pane.spec.ts`
- [x] T053 [P] Regenerate `tests/snapshots/index.html.snapshot` after `make build-frontend` (delete the snapshot, run `tests/test_template_snapshots.py` twice) and update `tests/integration/test_library_views.py` for the new markup
- [x] T054 [P] Update the docs portal user guide in `docs-portal/docs/user-guide/prompt-management.md`, `placeholders.md` and `pagination.md`, and the same pages under `docs-portal/i18n/{fr,de,es}/`: list and pane, prompt links, keyboard keys, phone flow
- [x] T055 [P] Update the Layout and Components sections of `docs/DESIGN.md` (list and reading pane replace the card grid; row, pane and placeholder highlight rules) and remove the card-grid description
- [x] T056 Run `make lint` and `make test`; confirm both coverage gates stay at or above 85%
- [x] T057 Run every scenario in [quickstart.md](quickstart.md) on a scratch instance, in light and dark and in French, and record the results in `specs/014-library-reading-pane/checklists/validation.md`; include SC-004: count the items fully visible at 1440 × 900 on `main` (card grid) and on this branch, and record both numbers (target: at least 50% more)

---

## Dependencies & Execution Order

- **Setup (T001–T002)** → **Foundational (T003–T011)** → stories.
- **US1 (Phase 3)** needs Foundational. It is the MVP: once cards go (T023), the pane is the only way to read a prompt, so T016–T023 (with T022a) land together.
- **US2 (Phase 4)** needs US1's pane (T018) for deep links; T028–T029 (sign-in) only need T005 and can start right after Foundational.
- **US3 (Phase 5)** needs US1 rows and pane.
- **US4 (Phase 6)** needs US1; T041–T042 (filters) only need the template and can run alongside US2/US3.
- **US5 (Phase 7)** needs US1; T048 needs US2's address handling.
- **US6 (Phase 8)** needs US1 rows and US3 keyboard selection (for the summary).
- **Polish** last.

```text
Setup → Foundational → US1 ─┬─> US2 ─> US5 (T048)
                            ├─> US3 ─> US6
                            ├─> US4
                            └─> US5 (T045–T047)
```

## Parallel Examples

- **Foundational**: T003, then T004 and T005 together; T008 and T011 alongside T009.
- **US1**: T012, T013, T014 together; then T015 alongside T016.
- **US2**: T025 and T026 together; T028 and T029 in parallel with US1 implementation.
- **US4**: T037 and T038 together; T041–T042 in parallel with T039–T040.
- **Polish**: T052, T053, T054, T055 together.

## Implementation Strategy

1. **MVP**: Setup, Foundational, US1. Validate quickstart scenarios 1, 2, 14, 15 at desktop width. Below `lg` the pane is not yet full screen, so do not ship the MVP alone to phone users: ship it together with US2 and US4, or keep the branch unmerged until then.
2. **Release candidate**: add US2 (addresses end to end) and US4 (phone). This covers every acceptance criterion in the issue except keyboard depth and skills summary.
3. **Complete**: US3, US5, US6, then Polish.

Each phase ends at a checkpoint where its stories pass their independent tests; stop and validate there before the next phase.
