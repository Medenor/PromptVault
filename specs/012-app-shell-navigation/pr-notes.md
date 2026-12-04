# Spec 012 PR description notes

Working notes that feed the pull request description for the app shell and persistent navigation work (issue #150). Sections are added as tasks complete (T001, T002, T064 and T065 follow later).

## T043 FR-007a result

No address encoding the old Favorites or Shared with me library filter exists, so FR-007a is satisfied trivially and no redirect was added.

What was checked, at the pre-feature baseline (commit 73c56d9) and on this branch:

- The library page (`/`) never read a query string for filters. The old Favorites and Shared with me filters were two checkboxes (`favorites-filter`, `shared-with-me-filter`) held in client memory (`searchState`); they never wrote to `location` or `history`, and the `/` handler took no filter parameters. A user could therefore not bookmark or share a filtered library address.
- Templates (`src/web/templates/**`): the only library links with a query string are the New menu links `/?new=prompt` and `/?new=skill` (spec 012, research R14). They are not filters and are left alone.
- `src/web/static/ts/` and `sw.ts`: `favorites=true` and `filter=shared-with-me` appear only inside `buildSearchUrl` in `src/web/static/ts/app/prompt-filters.ts`, which builds the `GET /api/prompts/search` request. That is an API address, not a library page address, and stays valid (the views fold their base filter into it). The service worker only precaches `/favorites`, `/shared` and `/skills` (the new view routes).
- `docs/` and `docs-portal/` (English, French, Spanish and German pages): `?filter=shared-with-me` is documented only as an API parameter in `docs/agents/api.md` and `docs-portal/docs/developer-api/reference.md` (and its translations), plus historical mentions in `docs/CHANGELOG.md`, `docs/ROADMAP.md` and `docs/archives/IMPROVEMENT_PLAN_2026-08.md`. No document links a library page with a favorites or shared filter in the address.

No code or test change for T043.

## Pre-existing e2e failure: "cached prompts remain viewable offline" (tests/e2e/offline-cache.spec.ts)

Not a regression of this feature. The test fails identically at the baseline commit 73c56d9 (temporary git worktree, same scratch-database `make dev` setup, project "Pixel 7", host e2e.localhost): after the offline reload the `#offline-indicator` shows, but no `.prompt-item` is rendered (`expect(page.locator('.prompt-item').first()).toBeVisible()` at the last check). The same failure shows on this branch. The three new per-view offline tests (favorites, shared, skills reload offline from the warmed shell) pass on this branch.

Two things to know when reproducing:

- The baseline spec cannot even log in: its `login()` helper uses `button[type="submit"]`, which matches both the Login and Verify buttons (strict mode violation). On this branch the helper uses `#login-form button[type="submit"]`. The baseline run above patched that selector in the scratch worktree only.
- Cause not investigated (out of scope): the prompt list is filled by a client-side `/api/prompts/search` call, and the shell page alone is precached, so the offline page has no list data to show.

Left as is for this PR.

## T063 mockup comparison

Compared `specs/012-app-shell-navigation/mockup/index.html` with the running app (`make dev` on a scratch database copy, host `e2e.localhost`, built from this branch) at 1280 px and 390 px, in light and dark, using Playwright screenshots (Chromium). Pairs captured per theme: Library (mock d1), Backups with the Settings menu open (d2), an admin page with the Account menu open (d3), and at 390 px the Library with the compact bar (m0), the drawer open on Favorites (m1) and an admin page with the Admin sections tabs (m2). Theme in the app was set through the stored theme preference, in the mockup through its `data-theme` toggle.

Result: the shell matches the approved layout in both themes at both widths. Logo and brand name, the four primary items with the 2 px underline on the current one, the New split button, the Settings and Account triggers, the Settings menu (Organize group, separators, check on the current entry, external Documentation link), the Account menu (user block, Profile, Language list with the check, Log out), the Admin sections band (label plus two tabs, two equal tabs at 390 px) and the drawer (same groups and order, EN FR ES DE segmented control, Log out, Documentation) all line up, and dark mode uses the same surfaces and contrast. No horizontal scroll at 390 px. No change to `app_shell.html` or the CSS was needed.

Deviations seen, none treated as drift:

| Where | Mockup | App | Verdict |
|---|---|---|---|
| Labelled bar | labels shown at 1280 | labelled from 1280 px, icon-only 768 to 1279 px | Known and intentional (research R10, updated). |
| Account trigger | avatar initial plus the user name ("alex") | person icon plus the fixed label "Account"; the user name and role are in the menu header | Contract `shell-markup.md` keeps the trigger name "Account" (stable accessible name, no layout shift while `/api/auth/me` loads). Accepted. |
| Account menu header, drawer label | initial "A" avatar, "Account: alex" | person icon, "Account" | Same reason. |
| Admin page at 390 px | search icon in the compact bar | no search icon | Intentional: the search toggle exists only where a library view lives (macro comment). |
| Drawer Settings group | no "Organize" sub-label | sub-label "Organize" over Categories and Tags | Matches the desktop Settings menu, which the mockup does show. |
| Library body | designed sidebar and card sample | the existing sidebar and prompt cards | Outside the shell; the mockup content is sample data. |

One thing to decide, outside the shell macro: at 390 px the Library still shows the pre-existing floating "+" button (`#new-prompt-fab` in `index.html`, from the 004 mobile work) on top of the New button now in the compact bar, so there are two New actions. The mockup does not draw the floating button. Removing it needs a decision and touches the mobile e2e specs, so it was left as is.

## T064 quickstart scenarios

Run against `make dev` on a scratch copy of a migrated database (copy taken with sqlite `.backup`; `users.theme` already present; a regular user `test_user_ui` with role viewer added to the copy only), host `e2e.localhost`, rate limiting off, ports 7900/7903, overrides passed as make arguments. Scenario 11 used `make dev AUTH_ENABLED=false` on the same copy. Scripted with Playwright (Chromium, desktop 1280 px unless the scenario says 390 px), once per theme (light and dark, via the stored theme preference; `html.dark` verified). Seed data: two prompts sharing a token, one favorite, created and deleted by the script. The server was stopped afterwards; `data/`, `data-dev`, docker-compose and the container on :7876 were not touched.

| # | Scenario | Light | Dark | Evidence |
|---|---|---|---|---|
| 1 | Regular user: Library, Backups, Categories, Tags, Import/Export, Profile | pass | pass | One `header[role=banner]`, identical Primary links and Settings menu entries on all six pages, no "Back to main menu" text or `nav.backToMain` key, Admin entry not visible to the viewer. |
| 2 | Admin: Admin from Settings, Users, Sessions | pass | pass | Settings, then Admin opens `/admin/users`; both admin pages show the Admin sections band (current tab Users / Sessions), Settings trigger `data-section="current"` with a 2 px underline, no `aria-current` in the four views. |
| 3 | Favorites / Shared / Skills: click, reload, new tab, history | pass | pass | Each view loads with the right `data-library-view`, title and current link after click, reload and a fresh tab; back and forward walk Skills, Shared, Favorites, Library and return. |
| 4 | Clear all filters inside Favorites | pass | pass | Search term and category set, `#clear-all-filters-btn` clears both (search empty, "All" active), still `/favorites`, still only the favorite is listed. |
| 5 | Search options | pass | pass | No `#favorites-filter` or `#shared-with-me-filter`; the only checkboxes are Case Sensitive and Select All. |
| 6 | Middle-click every nav item | pass | pass | 12 items (logo, 4 primary, 6 Settings and Account links incl. Admin and Profile, 2 New entries) each open the right address in a new tab with the full shell; the opener stays put. |
| 7 | Current item without colour | pass | pass | `aria-current="page"` on exactly one item; bold (600 against 500) and a 2 px bottom border; underline kept in forced-colors emulation; greyscale screenshot checked; Settings entry marked current with a check. Screen-reader wording itself is human only (T065). |
| 8 | Keyboard | pass | pass | Skip link is the first stop (`#main-content`, 3 px ring); all 8 header stops show a 3 px outline; Enter opens Settings, Arrow Down moves Categories, Tags, Import/Export, Escape closes and returns focus to the trigger. This run found and fixed a bug, see below. |
| 9 | 390 px drawer on every page type | pass | pass | Library, Favorites, Shared, Skills, Backups, Categories, Profile and Admin pages: drawer links equal the desktop bar and Settings menu links (plus the Admin sections on admin pages), no horizontal scroll closed or open, focus moves in and stays in the drawer, Escape closes it and returns focus to the menu button. |
| 10 | Language switch | pass | pass | en to fr, es, de and back: Favorites reads Favoris, Favoritos, Favoriten, Favorites; `<html lang>` follows; the choice survives a reload; the pressed button matches. |
| 11 | `AUTH_ENABLED=false` | pass | pass | On six pages no Shared with me, Profile, Log out, user name or Admin entry; the Account trigger is a "Language" trigger holding the four languages (switching to fr works); `/shared` answers a redirect to `/`; the drawer has no Shared, Profile, Admin or Log out and a Language group, no horizontal scroll. (`/admin/users` answers 401 JSON in this mode, which is existing behaviour and not a shell page.) |
| 12 | Offline | pass | pass | Offline, Backups shows the "needs an internet connection" alert and the page stays on `/`; offline, a hard load of the visited `/favorites` renders from the cached shell with the offline indicator. |
| 13 | Compare with the mockup | pass | pass | See "T063 mockup comparison"; deviations listed there, none treated as drift. |

Supporting runs against the same server: `tests/accessibility/shell-navigation.spec.ts` (chromium, 41 of 41 pass; it skips silently unless `ACCESSIBILITY_ADMIN_USERNAME` and `ACCESSIBILITY_ADMIN_PASSWORD` are set), and the Pixel 7 project of `tests/e2e/library-views.spec.ts`, `mobile-nav.spec.ts`, `mobile-shell.spec.ts` and `offline-cache.spec.ts` (125 pass, including "cached prompts remain viewable offline", which passed in this run). `tests/e2e/landmarks.spec.ts` could not run: it hardcodes `http://localhost:8003`; its checks are covered by scenarios 1 and 2 and by `shell-navigation.spec.ts`.

### Bug found and fixed in scenario 8 (Settings and Account menus did not work by keyboard)

Pressing Enter, Space or Arrow Down on the Settings or Account trigger either left focus on the trigger (arrow keys then did nothing) or opened and immediately closed the menu. Two causes in `src/web/static/ts/utils/dropdown.ts`:

1. The "is this item hidden" test used `el.closest('[hidden], .hidden')`, which also matches the shell's `hidden md:flex` wrapper around each trigger and menu, so every menu item counted as hidden and nothing could take focus. Now only a hidden ancestor between the item and the menu counts.
2. The page-wide `button-keyboard-activation.ts` turns Enter and Space on any button into a second click, which toggled the freshly opened menu shut. The trigger's key handler now stops propagation for the keys it handles.

Two Vitest cases were added to `src/web/static/ts/__tests__/dropdown.test.ts` (wrapper with `hidden md:flex`; Enter and Space with the page-wide activation installed); both fail without the fix. Mouse use was never affected, and the jsdom unit tests passed before because they had no hidden wrapper and no global activation handler. `npm run build` was rerun; the template snapshot test (`tests/test_template_snapshots.py`) still passes, no templates changed.

### Human-only steps left (T064 stays open, T065 stays open)

- SC-009: with the approved mockup beside the app, a first-time user finds Backups, Favorites and Log out on the first try. Record who ran it and the result here.
- SC-010 / T065: VoiceOver on macOS and iOS (reach Favorites, open Backups, switch language, log out, on the desktop shell and the drawer; "current page" is announced for the current item).
- Judgement call on the floating "+" button at 390 px (see T063).
- Optional: a real-device look at greyscale (scenario 7 was checked with a greyscale filter and forced-colors emulation only).

## T066 final verification

Run on the branch head (clean tree) with JWT keys present. Browser runs used `make dev` with env overrides as make arguments on a scratch copy of the migrated database (ports 7900/7903, host `e2e.localhost`, login `test_admin_ui` / `test_user_ui`, rate limiting off); servers stopped afterwards, `data/`, `data-dev`, docker-compose and the container on :7876 untouched.

| Command | Result | Numbers |
|---|---|---|
| `make lint` | only the known baseline failure | black, ruff, mypy (160 files), pytest collect, no-print, eslint and tsc pass; prettier fails on the same 16 `.claude/skills/**` files as the baseline and nothing else |
| `make check-file-sizes check-sw-cache-version` | pass | warnings only (largest `src/web/static/ts/app/versions.ts`, 735 lines) |
| `make test` (backend) | pass | 3085 passed, 46 skipped, 0 failed; coverage 89.74 % (baseline 89.64 %, gate 85 %) |
| `make test` (frontend, Vitest) | pass | 69 files, 787 tests passed; statements 97.55 % (baseline 97.31 %), branches 88.12 % (baseline 87.11 %), functions 96.72 %, gate 85 % |
| `npm run test:a11y:hygiene` | fails, pre-existing | 4 findings, all in `visual-landmark-check.spec.ts` (hardcoded credentials, hardcoded local URL, missing tag) and `keyboard-audit.spec.ts` (missing tag); neither file changed on this branch, `shell-navigation.spec.ts` is clean |
| Playwright `--project='Pixel 7'`: library-views, mobile-shell, mobile-nav, mobile-touch-targets, mobile-aria-audit, offline-cache | pass | 145 of 145, including "cached prompts remain viewable offline" (failed at baseline in the T064 note; passes now) |
| Playwright `tests/accessibility/shell-navigation.spec.ts --project=chromium` (ACCESSIBILITY_* creds) | pass | 41 of 41 |
| Playwright `mobile-filters.spec.ts --project='Pixel 7'` (server with `AUTH_ENABLED=false`) | pass with `--workers=1` | 7 of 7. With the default parallel workers 2 tests fail (list counts off by one or two) because `beforeAll` seeds a prompt per worker with the same title and token, so the "exactly one match" and total-count assertions see another worker's seed. Test-isolation flaw in the spec added with T017, not a product bug; not changed here |
| `tests/e2e/landmarks.spec.ts` | not run | hardcodes `localhost:8003`; covered by T064 scenarios 1 and 2 and `shell-navigation.spec.ts` |
| `npm run test:a11y` full matrix | not run | needs firefox and webkit browsers (not installed); chromium shell spec run above |

No code or snapshot changes were needed.

## T064 SC-009 hands-on check

Done by the repository owner (2026-12-04) on the throwaway dev environment: manual quickstart scenarios and the first-time-user check passed. No issues reported.

## T065 VoiceOver pass (SC-010)

Done by the repository owner (2026-12-04) with VoiceOver in Safari on macOS: reaching Favorites, opening Backups, switching language and logging out passed. Safari skips links on plain Tab by default; Option+Tab (or the "Press Tab to highlight each item" setting) reaches them, so that is browser behaviour, not a defect. iOS VoiceOver was not run.

## T002 init_test_admin.py

Run on a scratch copy of the migrated database (test users removed first): the first run created test_admin_ui (admin) and test_user_ui (viewer), a second run exited 0 and left 2 test users (idempotent). The runners themselves were confirmed by the T064/T066 runs. Note: the script default for test_user_ui is TestUser@Pass123456, while the scratch DBs used in T064/T066 had test_user_ui with TestAdmin@Pass123456.

## Floating "+" button removed

The mobile floating New Prompt button (#new-prompt-fab, key actions.newPromptFab) was removed at the owner's request: the shell's New menu replaces it. Specs updated (prompt-editor-discard smoke, tablet-landscape, gestures-a11y, mobile-aria-audit); index snapshot regenerated. Scratch-DB runs: 119 Pixel 7 specs pass; gestures-a11y "Edit visible / Delete reachable" and "Edit opens editor" fail only because the scratch DB's first card is a skill (no edit button), unrelated to this change. tests/smoke/prompt-editor-discard.spec.ts was updated but not run.

## T073 Spec-kit scaffolding on the branch

The `.gitignore` change (`.claude/*` with `!.claude/skills/`), `.claude/skills/speckit-*/SKILL.md` and `.specify/feature.json` come from separate, earlier commits (`2a6de69 chore: track spec-kit skills in .claude/skills` and the spec commit `ae194ae`), made by the repository owner, not from feature work. Recorded as intentional; they are the source of the known prettier failure on `.claude/skills/**` (baseline, see T001). They can be dropped from the PR if the owner prefers a separate one.
