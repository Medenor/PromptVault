<!-- SPDX-License-Identifier: MPL-2.0 -->

# Validation: Library list with a reading pane

Run on 2026-12-08, rebased on `0e53bce`, with `make e2e` (a throwaway, migrated SQLite app).
The quickstart scenarios were exercised by automated specs, not walked through by hand.

## Quickstart scenarios

| # | Result | Evidence |
| --- | --- | --- |
| 1, 3, 5 | Pass | `tests/e2e/library-reading-pane.spec.ts` (US2) |
| 2, 8, 9 | Pass (Chromium for the clipboard) | same spec (US3) |
| 4 | Pass | same spec; `tests/integration/test_prompt_addresses.py` for status and page source |
| 6, 7 | Pass | same spec; `tests/journeys/prompt-address.spec.ts` |
| 10, 14 | Pass | `tests/journeys/prompt-address.spec.ts` |
| 11, 12 | Pass | pane spec (US4), Pixel 7 and iPhone 14 |
| 13 | Pass | pane spec (US6) |
| 15 | Pass | `tests/journeys/sharing-visibility.spec.ts` |
| 16 | Pass (Chromium) | `tests/e2e/offline-cache.spec.ts` |
| 17 | Partial | Dark mode: `tests/accessibility/library-reading-pane.spec.ts`. French: scenarios 1 and 11 checked by screenshot; scenario 13 not checked in French |

## SC-004: items fully visible at 1440 × 900

| `main` (card grid) | This branch | Change |
| --- | --- | --- |
| 6 | 10 | +67% (target: at least +50%) |

## Suites

| Suite | Result |
| --- | --- |
| `make test` | Pass. Backend coverage 89.36%; frontend 938 tests |
| `make lint` | One Prettier warning on `.impeccable/config.json`, which this branch does not change |
| Desktop journeys | 13 of 13 |
| Smoke | 31 of 31 |
| Pixel 7 | One failure outside this feature (drawer order, below). The phone test that failed was fixed and its spec rerun |
| iPhone 14 | Failures outside this feature (below). The pane spec passes after the toolbar focus fix |
| Accessibility, Chromium | 140 failures, all also failing on `main` (141 there). The new library spec passes |

The accessibility suite on Firefox, WebKit and the mobile profiles was not run.

## Failures that also happen on `main`

- `mobile-shell.spec.ts`: the drawer order test does not expect the Trash link added by #208.
- `mobile-shell.spec.ts` and `mobile-aria-audit.spec.ts` (iPhone 14): drawer focus trap.
- `mobile-shell.spec.ts` (iPhone 14): focus visibility on `/manage-categories` is intermittent.

## Differences from the tasks

- T029: Log out (`utils/auth-nav.ts`) does not pass `next`, so the next person to sign in is
  not sent to the previous person's prompt.
- T049 and FR-036 were corrected: they expected skills in Shared with me, but the sharing
  endpoint rejects skills.
