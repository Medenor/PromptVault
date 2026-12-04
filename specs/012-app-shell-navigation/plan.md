# Implementation Plan: App Shell with Persistent Navigation

**Branch**: `012-app-shell-navigation` | **Date**: 2026-12-04 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/012-app-shell-navigation/spec.md`. Design gate cleared: [mockup/index.html](mockup/index.html) approved 2026-12-04.

## Summary

Replace five divergent header implementations and three drawer variants with one server-rendered shell (Jinja macro) on every signed-in page. The four library views (Library, Favorites, Shared with me, Skills) become real routes served by the existing library template, so they have their own URL, reload, new-tab and back/forward behaviour with no client routing. Settings (Organize, Import/Export, Backups, Profile, Admin) and Account (language, profile, log out) become two disclosure menus driven by one small TypeScript module; the mobile drawer carries the same items. Current location is rendered by the server (`aria-current`, bold, underline). No data model, API or migration change. Full rationale: [research.md](research.md).

## Technical Context

**Language/Version**: Python 3.14+ (FastAPI, Jinja2 templates); TypeScript (Vite build, Tailwind v4 utilities)

**Primary Dependencies**: FastAPI, Jinja2, i18next (client-side `data-i18n`), Vitest, Playwright, axe-based accessibility specs; no new dependency

**Storage**: N/A (no persisted data or migration; see [data-model.md](data-model.md))

**Testing**: pytest (integration and template snapshots), Vitest (unit, coverage gate), Playwright (e2e and accessibility), manual screen-reader pass

**Target Platform**: Self-hosted web app; desktop and mobile browsers, installable PWA with service worker

**Project Type**: web application (server-rendered pages plus TypeScript enhancements)

**Performance Goals**: no regression in first paint of the library; the shell adds no network request. Switching views is a full navigation, served from the service worker cache when offline.

**Constraints**: WCAG 2.2 AA (FR-027); light and dark parity; four locales; no horizontal scroll at 320 and 390 px; keep existing `landmarks.spec.ts` rules; coverage at or above 85 % on both stacks

**Scale/Scope**: about 11 signed-in templates adopt one macro; 3 new routes; 1 new TS module; 4 locale files; 4 template snapshots regenerated

## Constitution Check

*GATE: passed before Phase 0; re-checked after Phase 1 design.*

| Principle | Assessment | Status |
|---|---|---|
| I. Layered service architecture | Page routes stay thin: they pick a template and pass context. The three new views reuse one helper with the data-service calls `/` makes today; no new DB access in handlers beyond the existing pattern, no HTTP logic in services. | Pass |
| II. Test coverage gate (85 %) | Tests are planned with each work item (route contracts, `shell-menu`, view bootstrap, a11y, snapshots). No coverage-exempt code is added. | Pass |
| III. Security-first authentication | Only `GET` HTML routes are added, with the same cookie check, redirect and no-store headers as `/`; signed-out visitors never receive prompt data. Hiding the Admin entry is cosmetic; admin pages keep `get_admin_user`. No mutating endpoint changes. | Pass |
| IV. TypeScript-only frontend | New logic is `src/web/static/ts/shell-menu.ts` (typed `t('key')`); nothing is edited under `static/js/`. `npm run typecheck` and `npm run lint` gate the PR. | Pass |
| V. Database-backed persistence | No data stored or migrated. Language preference continues to use the existing mechanism. | N/A |
| Security and quality standards | No `eval`, no `innerHTML` with untrusted input (the shell renders static labels; usernames, if shown, go through `textContent`). Prettier and Black unchanged. | Pass |
| Development workflow | Branch `012-app-shell-navigation` follows `###-feature-name`; spec first (done), tests with code, snapshots regenerated, `make` targets only, Docker parity not affected (no env or dependency change). | Pass |

**Post-design re-check**: unchanged. The design adds no layer, dependency, storage or endpoint.

## Project Structure

### Documentation (this feature)

```text
specs/012-app-shell-navigation/
├── spec.md
├── plan.md              # this file
├── research.md          # Phase 0
├── data-model.md        # Phase 1 (no persisted data)
├── quickstart.md        # Phase 1
├── contracts/
│   ├── page-routes.md
│   ├── shell-markup.md
│   └── i18n-keys.md
├── mockup/index.html    # approved design reference
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks (not created here)
```

### Source Code (repository root)

```text
src/web/
├── routers/pages.py                       # shell context helper; shell context on page routes
├── app.py                                 # `/` plus /favorites, /shared, /skills share one library-page helper (data_service lives here)
├── templates/
│   ├── macros/
│   │   ├── app_shell.html                 # NEW: header, menus, Admin sections band, drawer, skip link
│   │   ├── index_header.html              # REMOVED (replaced by app_shell)
│   │   ├── page_header.html               # REMOVED
│   │   ├── mobile_drawer.html             # REMOVED (minimal/full/admin drawers)
│   │   ├── index_mobile_drawer.html       # nav part removed; search overlay and filters panel kept/moved
│   │   └── index_sidebar.html             # favorites / shared checkboxes removed
│   ├── index.html                         # shell, data-library-view, Filters panel, empty states
│   ├── manage_categories.html  manage_tags.html  import_export.html  backup_management.html
│   ├── auth/profile.html
│   └── admin/users.html  admin/sessions.html   # adopt app_shell; inline headers and back links removed
└── static/
    ├── ts/
    │   ├── shell-menu.ts                  # NEW: wires Settings/Account menus, language group, online-nav handler
    │   ├── utils/dropdown.ts              # NEW: initDropdown extracted from app/new-menu.ts (shared by New, Settings, Account)
    │   ├── mobile-nav.ts                  # element ids unified; behaviour kept
    │   ├── utils/auth-nav.ts              # ids updated (admin reveal, auth-only hiding)
    │   ├── utils/secondary-nav.ts         # initialises shell-menu
    │   ├── app/search.ts, app/index.ts, app/prompt-filters.ts   # remove checkbox handlers; read data-library-view
    │   └── sw.ts                          # precache the four view addresses
    ├── css/tailwind-globals.css           # only if a utility is missing (current-item underline)
    └── locales/{en,fr,es,de}.json         # keys per contracts/i18n-keys.md

tests/
├── integration/test_library_views.py      # NEW: route contract tests
├── integration/test_shell_markup.py       # NEW: one shell on every signed-in page, no back link
├── snapshots/*.snapshot                   # regenerated (4 files)
├── e2e/landmarks.spec.ts, mobile-nav.spec.ts, offline-cache.spec.ts   # extended
└── accessibility/*.spec.ts                # shell checks on each page type
src/web/static/ts/__tests__/shell-menu.test.ts, library-view.test.ts   # NEW
```

**Structure Decision**: the existing single web application (server templates plus TypeScript enhancements). No new package or project. One new template macro and one new TS module concentrate the shell; everything else is removal and adoption.

## Work breakdown (input to `/speckit-tasks`)

Ordered so each step leaves the app working and mirrors the spec's priorities.

1. **Shell macro and menus (US1, US3, US4 core).** Reuse the existing dropdown behaviour from `new-menu.ts` (extract, do not duplicate). On non-library pages New items are links to `/?new=prompt` and `/?new=skill` (research R14). Build `app_shell.html` from the mockup; add `shell-menu.ts`; adopt it on one settings page first (Backups) to prove the macro, then all signed-in pages, removing inline headers, `page_header`, drawers and every `nav.backToMain`. Admin sections band on the two admin pages (FR-002a).
2. **Library views (US2).** Shared page helper in `pages.py`, three new routes, `data-library-view`, `searchState` bootstrap, remove the two checkboxes and their handlers, keep view on Clear filters, Type select hidden on Skills, per-view empty states and document titles.
3. **Mobile filters panel (Foundational, before the shell lands on `index.html`) and drawer (US5).** First move the mobile search/filter controls out of the library drawer into the in-page Filters panel and drop the old drawer navigation, so the page never has two drawers (highest risk, own commit, see below). Then unify the drawer markup on `mobile-nav.ts` and finish the compact bar in US5.
4. **Accessibility pass (spec FR-027 to FR-034).** Landmarks and labels, focus order, target sizes, 320 px reflow, forced-colors, `lang` on language change, result-count live region.
5. **Offline and auth variants.** Online-only link handler, service worker precache of the views, anonymous-mode shell (no account items, Language trigger).
6. **Locales and snapshots (US6).** Keys in four locales, remove dead keys, regenerate snapshots, extend e2e and accessibility specs.
7. **Docs.** `/impeccable document` for `docs/DESIGN.md` Header and Navigation; update docs-portal text that names the old buttons (four languages).

Tests are written with each step (constitution II), not at the end.

## Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Moving mobile filters out of the drawer (duplicate `-mobile` ids across `search.ts`, `index.ts`, `prompt-filters.ts`) | Mobile search or filtering regresses | Do step 3 as its own reviewable commit; keep ids stable where possible; extend `prompt-filters.test.ts` and the mobile Playwright specs before moving markup. |
| Full navigation between views drops transient state (scroll, open editor) | Minor annoyance | Accepted by design (R2); editor-guard `beforeunload` behaviour already exists and is checked in e2e. |
| Admin entry appears after the role check (brief delay) | Visible pop-in | Same as today; admin pages render it immediately. Revisit only if reviewers object. |
| Snapshot regeneration hides unintended markup changes | Silent regressions | Review snapshot diffs line by line in the PR; the integration tests assert the shell contract independently. |

## Complexity Tracking

No constitution deviation. Nothing to justify.
