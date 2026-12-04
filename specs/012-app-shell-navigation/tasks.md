---
description: "Task list for App Shell with Persistent Navigation (#150)"
---

# Tasks: App Shell with Persistent Navigation

**Input**: Design documents in `specs/012-app-shell-navigation/` (plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md, mockup/index.html)

**Prerequisites**: plan.md, spec.md. The design gate is cleared (mockup approved 2026-12-04).

**Tests**: INCLUDED. The constitution (principle II) requires tests with the code and an 85 % coverage floor on both stacks. Within each story, write the test tasks first and confirm they fail before implementing.

**Organization**: grouped by user story from the spec so each story can be built and checked on its own.

## Format: `- [ ] [ID] [P?] [Story?] Description with file path`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: US1 to US6, matching `spec.md`
- Commands: `make lint`, `make test`, `python3 -m pytest …`, `npm run test:unit -- …`, `npx playwright test …`. Never start uvicorn or docker-compose by hand.
- Every new file gets the MPL 2.0 header (AGENTS.md). Every new string goes through i18n (`t('key')`, typed).

## Path conventions

`src/web/templates/…` (Jinja), `src/web/routers/` and `src/web/app.py` (routes), `src/web/static/ts/…` (TypeScript), `src/web/static/locales/*.json`, `tests/…` (pytest, Playwright), `src/web/static/ts/__tests__/` (Vitest).

---

## Phase 1: Setup

**Purpose**: know the starting state so regressions are attributable.

- [X] T001 Record the baseline on this branch: run `make lint` and `make test` and note any pre-existing failures and the current backend and frontend coverage figures in the PR description draft (no file change).
- [X] T002 [P] Confirm the Playwright and accessibility runners work locally: create the test admin with `scripts/init_test_admin.py`, then run `npx playwright test tests/e2e/landmarks.spec.ts` and `npm run test:a11y` once, and note the setup in the PR description draft (no file change).

---

## Phase 2: Foundational (blocks every user story)

**Purpose**: the shared shell, its menu behaviour, translations and routing context. No story starts until this is done.

**Checkpoint**: the shell macro renders on a scratch page, menus work by keyboard, locale parity passes.

- [X] T003 Add the new English strings and the two text changes (`nav.backupManagement` → "Backups", `nav.logout` → "Log out") (including `views.<view>.title`) from `specs/012-app-shell-navigation/contracts/i18n-keys.md` to `src/web/static/locales/en.json`. Do not remove any key yet (removals are T059).
- [X] T004 [P] Add the same keys, translated, to `src/web/static/locales/fr.json`.
- [X] T005 [P] Add the same keys, translated, to `src/web/static/locales/es.json`.
- [X] T006 [P] Add the same keys, translated, to `src/web/static/locales/de.json`. Then run `npm run test:unit -- locale-parity` and confirm it passes for all four files.
- [X] T007 Extract `initDropdown` from `src/web/static/ts/app/new-menu.ts` into a new `src/web/static/ts/utils/dropdown.ts` (export it; widen the item selector from `[role="menuitem"]` to also match `a[href]` and `button`; keep Enter/Space/arrows/Home/End/Escape/Tab/outside-click behaviour). `initNewMenu` keeps its behaviour by calling the shared function. Add `src/web/static/ts/__tests__/dropdown.test.ts` covering open, close, focus return, wrap-around, Tab close, outside click; the existing new-menu tests must still pass.
- [X] T008 Create `src/web/static/ts/shell-menu.ts` exporting `initShellMenu()`: initialise the Settings and Account menus with `initDropdown` (trigger and menu ids from `contracts/shell-markup.md`), and install one delegated click handler for `a[data-requires-online]` that, only when `navigator.onLine` is false, calls `preventDefault()` and `window.__requireOnlineNav(href)` (otherwise lets the browser navigate). Ignore key events whose target is an input, textarea, select or contenteditable (same rule as `isTypingTarget` in `global-shortcuts.ts`). Add `src/web/static/ts/__tests__/shell-menu.test.ts` (menus open and close; offline click is intercepted; online click is not; typing in an input is ignored).
- [X] T009 Add a shell-context helper to `src/web/routers/pages.py`: `shell_context(*, view=None, section=None, item=None, is_admin_page=False)` returning the dict described in `data-model.md` ("Shell context") plus `auth_enabled` from `auth_settings`. Add `tests/unit/web/test_shell_context.py` (each argument combination; `auth_enabled` follows the setting).
- [X] T010 Create `src/web/templates/macros/app_shell.html` with `shell(view, section, item, auth_enabled, is_admin_page)`: skip link (`nav.skipToMainContent`), `header[role=banner]`, brand link, `nav[aria-label=Primary]` (Library, Favorites, Shared with me, Skills as `<a href>`; Shared with me omitted when `auth_enabled` is false), and the New dropdown (items are links to `/?new=prompt` and `/?new=skill` unless `view` is set, in which case they are the buttons `#new-prompt-btn` and `#import-skill-btn`). Current-location rules from research R9 for the primary items (`aria-current="page"`, bold plus 2 px underline, forced-colors `Highlight` in `src/web/static/css/tailwind-globals.css` only if no utility exists). All text through `data-i18n`. Follow `mockup/index.html`. Checkpoint: render the macro on a scratch route and confirm the bar matches the mockup before continuing.
- [X] T011 Add to `app_shell.html` the Settings and Account disclosure panels: Settings (Organize group with Categories and Tags, Import/Export, Backups, Profile, Admin hidden by default, Documentation as an external link with `data-docs-portal-link` and the accessible name `nav.documentationExternal`) and Account (user block, Profile, Language group, Log out). Each panel is a button with `aria-expanded` and `aria-controls` revealing a list of links, labelled with `accessibility.labels.settingsMenu` / `accountMenu`. Online-only links carry `data-requires-online`. Current rules: Settings trigger `data-section="current"`, the page's entry `aria-current="page"` plus a check icon.
- [X] T012 Add to `app_shell.html` the Admin sections `nav` band (`aria-label` from `accessibility.labels.adminSections`, links Users and Sessions, same current-location cue), rendered only when `section == 'admin'`; the Admin entry renders visible when `is_admin_page` is true.
- [X] T013 Add to `app_shell.html` the drawer markup: `role=dialog`, `aria-modal="true"`, the same items, groups and order as the desktop bar, 44 px rows, close button, `hidden`/`inert` while closed, and the menu trigger `#mobile-menu-toggle` in the compact bar.
- [X] T014 [P] Update `src/web/static/ts/utils/auth-nav.ts` (`hideAuthOnlyElements`, `revealAdminButtons`) for the new shell ids (account section, Shared with me, Admin link desktop and drawer); update `src/web/static/ts/__tests__/auth-nav.test.ts` to match.
- [X] T015 [P] Update `src/web/static/ts/mobile-nav.ts` to the unified drawer ids from T013 and make the inactive navigation non-exposed: the drawer is `hidden`/`inert` at 768 px and above, the desktop menus are hidden below 768 px, and the drawer closes when the viewport crosses the breakpoint (FR-028, US5 scenario 6). Extend the existing `mobile-nav` unit tests accordingly.
- [X] T016 Wire `initShellMenu()` into `src/web/static/ts/utils/secondary-nav.ts` (`initSecondaryNav`) and into the library start-up in `src/web/static/ts/app/index.ts`. Logout buttons keep using `logout()` from `utils/auth-nav.ts`.
- [X] T017 Move the mobile search and filter controls (search field, case sensitive, categories, tags, clear filters) out of `src/web/templates/macros/index_mobile_drawer.html` into a collapsible **Filters** panel at the top of the library body in `src/web/templates/index.html` (narrow screens only; `nav.filters` as the label, `aria-expanded`/`aria-controls`). Keep the element ids that `app/search.ts`, `app/index.ts` and `app/prompt-filters.ts` use, and keep the search overlay (`src/web/static/ts/search-overlay.ts`) working. Do not carry the mobile Favorites and Shared with me checkboxes over (FR-010); their handlers already use optional chaining. Write `tests/e2e/mobile-filters.spec.ts` first (at 390 px, search and a category filter work through the panel) and make it pass. Do this as its own commit; it is the riskiest change.
- [X] T018 Remove the navigation part of `nav_drawer` from `src/web/templates/macros/index_mobile_drawer.html` (keep `search_overlay`, and `sidebar_backdrop` only if still used), so the page has a single drawer once the shell is adopted in T028.

---

## Phase 3: User Story 1 - One shell on every page (Priority: P1) 🎯 MVP

**Goal**: every signed-in page renders the same shell; the admin header, the other header variants and every "Back to main menu" link are gone.

**Independent Test**: open the library, a settings page and an admin page as admin; the same header and navigation appear on each, the Admin sections band appears only on admin pages, and no "Back to main menu" exists anywhere.

### Tests for US1 (write first, expect failures)

- [X] T019 [P] [US1] Create `tests/integration/test_shell_markup.py`: for `/`, `/manage-categories`, `/manage-tags`, `/import-export`, `/backup-management`, `/auth/profile`, `/admin/users`, `/admin/sessions` (authenticated; admin for the admin pages) assert exactly one `header[role=banner]`, one `nav` labelled Primary, the skip link is the first focusable element, no `data-i18n="nav.backToMain"`, no "PromptVault Admin" title, and the Admin sections band exists only on the two admin pages. Also assert the top-level controls in the banner are at most one New action, the four primary links, one Settings trigger and one Account trigger (FR-005, SC-002), and that no other banner control carries the primary blue fill class. Assert `/auth/login` and `/auth/register` contain no shell.
- [X] T020 [P] [US1] Extend `tests/e2e/landmarks.spec.ts` with `/backup-management`, `/import-export`, `/auth/profile` and `/admin/sessions`, and assert every `nav` on a page has a distinct non-empty `aria-label`.

### Implementation for US1

- [X] T021 [US1] Pass the shell context from every page route in `src/web/routers/pages.py` using `shell_context` (values in `contracts/page-routes.md`, "Unchanged routes that now render the shell") and from the `/` route in `src/web/app.py` (`view="library"`).
- [X] T022 [US1] Adopt the shell in `src/web/templates/manage_categories.html`: replace the `page_header` call and the drawer macro with `app_shell.shell(...)`.
- [X] T023 [P] [US1] Adopt the shell in `src/web/templates/manage_tags.html` (same replacement).
- [X] T024 [P] [US1] Adopt the shell in `src/web/templates/backup_management.html` (same replacement; drop the `truncate_title` variant).
- [X] T025 [P] [US1] Adopt the shell in `src/web/templates/import_export.html`, replacing the inline header and drawer (header block near lines 31 to 67).
- [X] T026 [P] [US1] Adopt the shell in `src/web/templates/auth/profile.html`, replacing the inline header and drawer.
- [X] T027 [P] [US1] Adopt the shell in `src/web/templates/admin/users.html` and `src/web/templates/admin/sessions.html` (`section='admin'`, `is_admin_page=True`), replacing the "PromptVault Admin" header, the inline nav and `admin_nav_drawer`. Check `src/web/static/ts/admin-users.ts`, `admin-sessions.ts` and `admin-users/` for references to removed ids.
- [X] T028 [US1] Adopt the shell in `src/web/templates/index.html`: replace `index_header.site_header()` and the library drawer navigation with the shell (the filters already live in the Filters panel from T017, and the old drawer navigation is gone from T018, so `#mobile-sidebar` exists once).
- [X] T029 [US1] Make New work from every page (research R14): in `src/web/static/ts/app/index.ts`, on load read the `new` query parameter (`prompt` or `skill`), run the same handler as `#new-prompt-btn` or `#import-skill-btn`, then remove the parameter with `history.replaceState`. Add `src/web/static/ts/__tests__/new-action-param.test.ts` (prompt, skill, unknown value ignored, parameter removed, no re-trigger on reload).
- [X] T030 [US1] Delete the dead markup and scripts once every page has adopted the shell: `src/web/templates/macros/page_header.html`, `macros/index_header.html`, `macros/mobile_drawer.html`, and the handlers for the removed `#admin-btn`, `#profile-btn`, `#import-export-btn`, `#backup-btn`, `#more-menu-btn` (grep each id before deleting; also `window.__requireOnlineNav` onclick strings in templates). `make lint` and the Vitest suite must pass.

**Checkpoint**: US1 works alone. Run `quickstart.md` scenarios 1, 2 and 13.

---

## Phase 4: User Story 2 - Favorites, Shared with me and Skills as their own views (Priority: P1)

**Goal**: three new addressable views of the library; reload, bookmark, new tab and back/forward keep the view; the view checkboxes are gone.

**Independent Test**: from the navigation open Favorites, reload and see the same view; repeat for Shared with me and Skills; paste each address into a new tab.

### Tests for US2 (write first)

- [X] T031 [P] [US2] Create `tests/integration/test_library_views.py` per `contracts/page-routes.md` ("Contract tests" 1 to 3): authenticated `200` with the right `aria-current` and `data-library-view`; signed-out `302` to `/auth/login` with the no-store headers and no prompt data in the body; anonymous mode serves `/favorites` and `/skills`, redirects `/shared` to `/`.
- [X] T032 [P] [US2] Create `src/web/static/ts/__tests__/library-view.test.ts`: the view from `data-library-view` sets `favorites`, `sharedWithMe` or `itemType` in `searchState`; clear-filters resets search, category, tag and case sensitivity but keeps the view's base filter; the Type control is hidden on Skills.
- [X] T033 [P] [US2] Update `src/web/static/ts/app/__tests__/prompt-filters.test.ts` for the removed checkboxes (the filters still serialise to `favorites=true`, `filter=shared-with-me`, `item_type=skill`).

### Implementation for US2

- [X] T034 [US2] In `src/web/app.py` add `_library_page(request, view)` holding today's `/` logic (anonymous mode, cookie check, redirect with no-store headers and cookie deletion, data-service calls) with `library_view` and the per-view title in the template context. Make `GET /` call it with `library`.
- [X] T035 [US2] In `src/web/app.py` register `GET /favorites`, `GET /shared` (redirect to `/` in anonymous mode) and `GET /skills`, all through `_library_page`.
- [X] T036 [US2] In `src/web/templates/index.html`: per-view fallback `<title>` (`PromptVault - Library|Favorites|Shared with me|Skills`) and `data-library-view` on `<main id="main-content">`, both driven by the `library_view` context value.
- [X] T037 [US2] In `src/web/templates/index.html`: a visible `h1` naming the view, a polite live region announcing the result count (`views.resultCount`) after search or filter changes, and the per-view empty states (`views.<view>.empty`) each with a next step.
- [X] T038 [US2] Localise the view titles (FR-025): once i18n has loaded, set `document.title` to `PromptVault - ` plus `t('views.<view>.title')` for the current `data-library-view` (in `src/web/static/ts/app/index.ts` start-up, typed key). Add a case to `src/web/static/ts/__tests__/library-view.test.ts` (title follows the view and the language).
- [X] T039 [US2] In `src/web/static/ts/app/search.ts`, `app/index.ts` and `app/prompt-filters.ts`: remove the Favorites and Shared with me checkbox handlers and ids (`favorites-filter`, `shared-with-me-filter`, and the `-mobile` and `-label` variants), read `data-library-view` once at start and fold it into `searchState`, and make the clear-filters function keep the view's base filter.
- [X] T040 [US2] Remove the Favorites and Shared with me checkbox blocks from `src/web/templates/macros/index_sidebar.html` (the mobile twins are not carried over in T017).
- [X] T041 [US2] Hide `#item-type-control` (the Type select) on the Skills view in `src/web/templates/index.html` and make `app/search.ts` ignore it there.
- [X] T042 [US2] In `src/web/static/ts/sw.ts` extend `precacheShell` to warm `/favorites`, `/shared` and `/skills` as well as `/`. Add a case to `tests/e2e/offline-cache.spec.ts`: a visited view reloads offline.
- [X] T043 [US2] Verify FR-007a: search the templates, `src/web/static/ts/`, `sw.ts`, `docs/` and `docs-portal/` for any link, bookmark text or address that encodes `favorites` or `filter=shared-with-me` on the library, and record the result in the PR description. If one exists, add a redirect to the matching view that keeps the other parameters; otherwise no code is needed.
- [X] T044 [P] [US2] Create `tests/e2e/library-views.spec.ts`: each view loads at its address, survives reload, opens in a new tab, back/forward moves between visited views, and search inside Favorites stays within favorites.

**Checkpoint**: US1 and US2 together are the main value of the issue. Run scenarios 3, 4 and 5.

---

## Phase 5: User Story 3 - New tab and a non-colour current-page marker (Priority: P1)

**Goal**: every navigation item is a real link, and the current location is identifiable without colour and by assistive technology.

**Independent Test**: middle-click each item; on every page exactly one item is current; greyscale and forced-colors views still show it; a screen reader announces "current page".

- [X] T045 [P] [US3] Create `tests/accessibility/shell-navigation.spec.ts`: no shell item that leads to a page is a `button`; every such item has an `href`; exactly one `aria-current="page"` on library views and none on a prompt opened in place; the current item differs from a sibling by `font-weight` and `border-bottom-width` (not colour alone); with forced-colors emulation the underline remains visible; tab order starts at the skip link and every control shows the focus ring; pointer targets in the bar are at least 24 by 24 CSS px (FR-031); the primary and Admin sections navs are `nav` landmarks with distinct labels and the Settings and Account panels expose `aria-expanded` (FR-028).
- [X] T046 [US3] Verify and complete the current-location rules in `src/web/templates/macros/app_shell.html` for non-library pages (a prompt opened in place marks nothing in the four views; settings and admin pages mark the Settings trigger and the matching menu entry) and the forced-colors rules in `src/web/static/css/tailwind-globals.css`. Fix whatever T045 reports.
- [X] T047 [US3] Add a case to `tests/e2e/offline-cache.spec.ts`: offline, clicking Backups shows the existing "unavailable offline" notice and does not navigate; online, the same link navigates normally and opens in a new tab on middle click.

**Checkpoint**: scenarios 6, 7 and 8 pass.

---

## Phase 6: User Story 4 - Settings group and account menu (Priority: P2)

**Goal**: management pages live in one Settings group; language, profile and log out live in the Account menu; account-only items vanish when authentication is disabled; Admin shows only to admins.

**Independent Test**: sign in as a regular user and as an admin and compare the Settings menu; switch language from the Account menu; run once with authentication disabled.

- [X] T048 [P] [US4] Create `tests/integration/test_shell_auth_variants.py`: authenticated regular user (Admin entry hidden by default), admin pages (Admin entry visible), `AUTH_ENABLED=false` (no Shared with me, Profile, Log out or user name; a Language trigger instead of the Account trigger).
- [X] T049 [P] [US4] Add Vitest cases to `src/web/static/ts/__tests__/shell-menu.test.ts` for the language group: choosing a language sets `aria-pressed`, calls the existing language switch and updates `document.documentElement.lang`.
- [X] T050 [US4] Implement the language group in the shell: adapt `src/web/templates/macros/language_selector.html` (and its TypeScript in `src/web/static/ts/utils/i18n.ts` or the module that handles the selector) to buttons with `aria-pressed` inside `role="group"`, and set `document.documentElement.lang` on change (FR-034).
- [X] T051 [US4] Implement the auth-disabled variant in `src/web/templates/macros/app_shell.html` (Language trigger instead of Account; no Shared with me, Profile or Log out) and confirm `hideAuthOnlyElements` in `utils/auth-nav.ts` no longer needs ids that were removed.
- [X] T052 [US4] Confirm the Documentation link keeps working through `src/web/static/ts/utils/docs-portal.ts` (`[data-docs-portal-link]`), opens as an external link, and update `src/web/static/ts/__tests__/docs-portal.test.ts` if the markup changed.
- [X] T053 [US4] Confirm `Log out` (`#logout-btn`, `#logout-btn-mobile`) and admin reveal are wired on every page through `utils/secondary-nav.ts` and `app/index.ts`; add a Vitest case for logout from the new Account menu.

**Checkpoint**: scenarios 10 and 11 pass.

---

## Phase 7: User Story 5 - The same navigation on a phone (Priority: P2)

**Goal**: at 390 px a drawer holds the same items; no page scrolls sideways. (The library's mobile filters already live in the in-page Filters panel from T017.)

**Independent Test**: at 390 px open each page type; no horizontal scroll; the drawer lists the same destinations as desktop; Escape closes it and returns focus.

### Tests for US5 (write first)

- [X] T054 [P] [US5] Create `tests/e2e/mobile-shell.spec.ts` at 390 px: no horizontal overflow on each page type (`scrollWidth <= clientWidth`); the drawer lists the same destinations and groups as the desktop bar; Escape, outside tap and the close button close it and return focus to the trigger; focus stays inside while open; rows are at least 44 px tall; reflow at 320 px and at 400 % zoom (FR-032); the Filters panel exposes search, case sensitive, categories, tags and clear filters; no item hides behind a sticky bar when focused.
- [X] T055 [P] [US5] Extend `tests/e2e/mobile-nav.spec.ts`, `tests/e2e/mobile-touch-targets.spec.ts` and `tests/e2e/mobile-aria-audit.spec.ts` for the unified drawer ids and the compact bar.

### Implementation for US5

- [X] T056 [US5] Implement the compact bar and responsive rules in `src/web/templates/macros/app_shell.html` (research R10): below 768 px logo, search, New and the menu button; from 768 to 1023 px the brand name hides and Settings and Account show icons only with their labels moved to `sr-only`; no transition on the drawer under `prefers-reduced-motion`.
- [X] T057 [US5] Verify `src/web/static/ts/mobile-nav.ts` focus trap, scroll lock and focus return with the unified drawer (T015), and fix what T054 reports.

**Checkpoint**: scenario 9 passes in light and dark.

---

## Phase 8: User Story 6 - Translations and snapshots (Priority: P3)

**Goal**: every shell string exists in all four languages; template snapshots reflect the new shell.

**Independent Test**: switch to each language and visit one page of each type; no raw key or missing text; `tests/test_template_snapshots.py` passes against regenerated baselines.

- [X] T058 [P] [US6] Create `src/web/static/ts/__tests__/shell-i18n-keys.test.ts`: every `data-i18n` key used in `src/web/templates/macros/app_shell.html` exists in `en.json`, `fr.json`, `es.json` and `de.json`.
- [X] T059 [US6] Remove the dead keys (`nav.backToMain`, `nav.showFavorites`, `nav.showAll`, `nav.more`; keep `sharing.shared_with_me` if still used) from all four locale files after a repository-wide search shows no remaining use; run `npm run test:unit -- locale-parity`.
- [X] T060 [US6] Regenerate the template snapshots: delete the four files under `tests/snapshots/`, run `python3 -m pytest tests/test_template_snapshots.py` once to write the new baselines, run it again to confirm it passes, and review the diffs line by line.

---

## Phase 9: Polish and cross-cutting

- [X] T061 [P] Refresh `docs/DESIGN.md` (Header and Navigation sections) and `.impeccable/design.json` with `/impeccable document` (choose "refresh"); the old sections describe the previous header.
- [X] T062 [P] Search `docs-portal/docs/**` in all four languages for the old header buttons and "Back to main menu"; update the pages and screenshots that name them.
- [X] T063 [P] Check that the shell matches `specs/012-app-shell-navigation/mockup/index.html` at 1280 px and 390 px in light and dark (capture with `impeccable shot`); fix drift.
- [X] T064 Run all 13 scenarios in `quickstart.md` in light and dark and tick the done checklist in that file. Add the SC-009 hands-on check: with the approved mockup beside the app, a first-time user finds Backups, Favorites and Log out on the first try; record who ran it and the result in the PR.
- [X] T065 Manual screen-reader pass (VoiceOver on macOS and iOS): reach Favorites, open Backups, switch language and log out, on the desktop shell and the drawer (SC-010); record the result in the PR.
- [X] T066 Run `make lint`, `make test`, `npm run test:a11y`, and the targeted Playwright specs; confirm backend and frontend coverage are at or above 85 % and not below the T001 baseline.
- [X] T067 Update `specs/012-app-shell-navigation/spec.md` Open Questions to record the mockup decisions (top bar, Organize as a group of two links, Documentation in the Settings menu) and tick any remaining items in `checklists/requirements.md`.

---

## Dependencies and execution order

```text
Phase 1 Setup
   └─> Phase 2 Foundational (T003-T018)
          ├─> Phase 3 US1 (T019-T030)  ── MVP
          │       └─> Phase 4 US2 (T031-T044)      needs the shell on index.html
          │       └─> Phase 5 US3 (T045-T047)      needs the shell on all pages
          │       └─> Phase 6 US4 (T048-T053)      needs the shell macro and menus
          │       └─> Phase 7 US5 (T054-T057)      needs the shell on index.html and the unified drawer
          └─> Phase 8 US6 (T058-T060)              i18n test after the macro; key removal after US1 and US2; snapshots last
Phase 9 Polish: after the stories you ship
```

Within a story: tests, then route or markup, then script, then verification.

Specific constraints:
- The macro tasks T010 to T013 run in order and depend on the locale keys (T003 to T006) and the context helper (T009). Stop after T010 and compare with the mockup.
- T016 depends on T008.
- T017 and T018 (Filters panel, old drawer navigation removed) must be done before the shell is adopted on `index.html` (T028), so the page has one drawer at all times. They are Foundational and do not wait on US2.
- T021 must precede T022 to T028.
- T030 runs only after T022 to T028 are all done.
- T036, T037 and T038 all edit or depend on `index.html`; do them in order.
- T060 (snapshots) runs after every template change in US1 to US5.

## Parallel opportunities

| Group | Tasks |
|---|---|
| Locale files | T004, T005, T006 (after T003 fixes the key list) |
| Foundational scripts | T014, T015 (independent of each other once the drawer ids from T013 are agreed) |
| US1 page adoption | T023, T024, T025, T026, T027 (different templates, after T021) |
| US1 tests | T019, T020 |
| US2 tests | T031, T032, T033, T044 |
| US5 tests | T054, T055 |
| Polish | T061, T062, T063 |

Example: after T021, one person adopts `import_export.html` and `auth/profile.html` while another adopts the two admin pages and the tag and backup pages.

## Implementation strategy

- **MVP**: Phases 1, 2 and 3 (US1). The app gets one consistent shell and loses the back links. Shippable on its own, though the library views still use checkboxes.
- **Value complete for the issue**: add Phase 4 (US2) and Phase 5 (US3). This is the P1 set: views as places, real links, current-page marker.
- **Then** Phase 6 (US4) and Phase 7 (US5), then US6 and polish. The issue's acceptance criteria are all met only when every phase is done.
- Commit per phase, and T017 (moving mobile filters) as its own commit, since it is the riskiest change.
- Stop at each checkpoint and run the listed `quickstart.md` scenarios before moving on.

## Summary

| Phase | Tasks | Count |
|---|---|---|
| 1 Setup | T001 to T002 | 2 |
| 2 Foundational | T003 to T018 | 16 |
| 3 US1 (P1) | T019 to T030 | 12 |
| 4 US2 (P1) | T031 to T044 | 14 |
| 5 US3 (P1) | T045 to T047 | 3 |
| 6 US4 (P2) | T048 to T053 | 6 |
| 7 US5 (P2) | T054 to T057 | 4 |
| 8 US6 (P3) | T058 to T060 | 3 |
| 9 Polish | T061 to T067 | 7 |
| **Total** | | **67** |

---

## Phase 10: Convergence

**Purpose**: remaining gaps found by `/speckit-converge` on 2026-12-04, most severe first.

- [X] T068 Raise the dark-theme current-location underline in `src/web/templates/macros/app_shell.html` (`dark:aria-[current=page]:border-blue-600`) to at least 3:1 against both the header (gray-800) and the Admin sections band (gray-700), keeping the underline visible in forced-colors, and extend `tests/accessibility/shell-navigation.spec.ts` to assert the contrast in dark theme, per FR-033 and the DESIGN.md Contrast Floor Rule (contradicts)
- [X] T069 Add an axe pass (WCAG 2 A and AA tags) over every signed-in page type in `tests/accessibility/shell-navigation.spec.ts`, using `SHELL_PAGES`: the desktop bar with the Settings and Account menus open, and the 390 px drawer open, per SC-006, FR-021 and FR-028 and the axe requirement in `contracts/shell-markup.md` (partial)
- [X] T070 In `src/web/templates/index.html`, render server-side prompt cards into `#prompts-list` only when `library_view == 'library'` (show the skeleton on Favorites, Shared with me and Skills) so an unfiltered list never flashes or stays on a view when the fetch fails in anonymous mode, per US2 AC1, AC3, AC4, FR-007 and FR-011; add a case to `tests/integration/test_library_views.py` (partial)
- [X] T071 Make `tests/e2e/mobile-filters.spec.ts` pass with parallel workers: give each worker a unique seed title and token (for example from `testInfo.workerIndex`), or mark the file serial, per the T017 deliverable (partial)
- [X] T072 Tick the three completed items in the done checklist of `specs/012-app-shell-navigation/quickstart.md` section 5 (`make lint` and `make test`, locale parity, DESIGN.md refresh), per T064, T061 and T066 (partial)
- [X] T073 Review the spec-kit scaffolding carried on this branch (`.gitignore` change `.claude/*` with `!.claude/skills/`, `.claude/skills/speckit-*/SKILL.md`, `.specify/feature.json`): move it to a separate commit or PR, or record it as intentional in `specs/012-app-shell-navigation/pr-notes.md`, per the tasks scope (unrequested)
