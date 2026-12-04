# Quickstart: validating the app shell

**Feature**: 012-app-shell-navigation | Contracts: [page-routes](contracts/page-routes.md), [shell-markup](contracts/shell-markup.md), [i18n-keys](contracts/i18n-keys.md)

Use the Makefile only (project rule): never start uvicorn or docker-compose by hand. See `docs/DEVELOPMENT.md` for the `make dev` overrides and the scratch-database notes.

## 1. Prerequisites

- Dependencies installed (`make` targets handle this); a scratch database, not the live instance.
- One regular user and one admin user (the repo's `scripts/init_test_admin.py` creates an admin for UI tests).

## 2. Run

```bash
make dev        # backend :7870, frontend :7873
```

Open the app on `:7873` (or `:7870` for the built assets).

## 3. Manual scenarios (map to spec stories)

| # | Scenario | Expected | Spec |
|---|---|---|---|
| 1 | Sign in as a regular user. Visit Library, Backups, Categories, Import/Export, Profile. | Same header and navigation on each; no "Back to main menu" anywhere. | US1, FR-001, FR-003 |
| 2 | Sign in as admin. Open Admin from Settings, then Users and Sessions. | Shared header plus the Admin sections band; Settings trigger underlined; none of the four views marked. | US1, FR-002, FR-002a |
| 3 | Click Favorites, reload; repeat for Shared with me and Skills. Paste each address into a new tab. | Same view each time; back/forward walks the visited views. | US2, FR-007, FR-008 |
| 4 | In Favorites, run a search, pick a category, press Clear all filters. | Search and category clear; still only favorites. | FR-009, R3 |
| 5 | Open the search options. | Only Case sensitive and its siblings; no Favorites or Shared with me checkbox. | FR-010 |
| 6 | Middle-click every nav item. | Each opens the right page in a new tab with the full shell. | US3, FR-018 |
| 7 | Switch the OS to greyscale, or inspect the current item. | The current item is identifiable by bold and underline; screen reader announces "current page". | FR-019 |
| 8 | Keyboard only: Tab from the page top. | Skip link first; every control shows the 3 px ring; Enter opens Settings, arrows move, Escape closes and returns focus. | FR-020, FR-029 |
| 9 | Narrow to 390 px (DevTools). Open the drawer on each page type. | Drawer lists the same items and groups as the desktop bar; no horizontal scroll; Escape closes and returns focus. | US5, FR-023, FR-024 |
| 10 | Switch language in the Account menu, then check `<html lang>`. | Shell appears in the chosen language, `lang` updated. | FR-016, FR-034 |
| 11 | Run with `AUTH_ENABLED=false`. | No Shared with me, Profile, Log out or user name; Account becomes a Language control; `/shared` redirects to `/`. | US4 scenario 7, R6 |
| 12 | Go offline (DevTools) and click Backups, then a visited view. | Backups shows the offline notice and does not navigate; a visited view reloads from the cached shell. | R8 |
| 13 | Compare with the mockup: `specs/012-app-shell-navigation/mockup/index.html`. | Desktop (1280) and 390 px match the approved layout in light and dark. | FR-022 |

## 4. Automated checks

```bash
make lint       # formatting, lint, typecheck (both stacks)
make test       # backend + frontend suites with the 85 % coverage gates
```

Targeted runs while developing:

```bash
python3 -m pytest tests/test_template_snapshots.py tests/integration -k "shell or library_view" -q
npm run test:unit -- shell-menu locale-parity prompt-filters
npm run test:a11y
npx playwright test tests/e2e/landmarks.spec.ts tests/e2e/mobile-nav.spec.ts tests/e2e/offline-cache.spec.ts
```

Snapshots: after the markup change, delete the four files under `tests/snapshots/` and re-run `tests/test_template_snapshots.py` once to write the new baselines, then re-run to confirm they pass. Review the regenerated diffs, since they are the visible record of the new shell.

## 5. Done checklist

- [X] Scenarios 1 to 13 pass in light and dark.
- [X] `make lint` and `make test` pass; coverage still at or above 85 % on both stacks. (`make lint` fails only on the pre-existing prettier check of `.claude/skills/**`; see pr-notes.md T066.)
- [X] Locale parity passes for `en`, `fr`, `es`, `de`.
- [X] Manual VoiceOver pass recorded (macOS done; iOS not run), SC-010.
- [X] `docs/DESIGN.md` Header and Navigation sections refreshed with `/impeccable document`.
