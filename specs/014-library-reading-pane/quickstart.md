<!-- SPDX-License-Identifier: MPL-2.0 -->

# Quickstart: Validate the Reading Pane

## Prerequisites

- Dependencies installed (`make install`), JWT keys and `.env` present.
- A scratch SQLite database at the Alembic head, copied from a dev database (see `docs/agents/testing.md`; never point at `data-dev` or the production Compose stack).
- About 30 prompts across categories, tags and placeholders, two skills, one prompt shared to a second user with read rights, and one prompt in Trash.

Run the dev servers on isolated ports with the scratch database:

```bash
make dev DATABASE_URL=sqlite:////abs/path/scratch.db PROMPTVAULT_DATA_DIR=/abs/path \
  BACKEND_PORT=7880 FRONTEND_PORT=7883 PORT=7880 UVICORN_RELOAD=false
```

Open `http://e2e.localhost:7880/` so the browser session stays separate from your own.

## Automated checks

```bash
make lint
make test                      # pytest and Vitest with the 85% gates
npx playwright test --project=<e2e project> tests/e2e/library-reading-pane.spec.ts
npx playwright test --project=<accessibility project> tests/accessibility/library-reading-pane.spec.ts
```

Regenerate template snapshots after the frontend build when the template changes (delete `tests/snapshots/*.snapshot`, run the snapshot test twice).

## Manual scenarios

| # | Steps | Expected | Spec |
| --- | --- | --- | --- |
| 1 | At 1440 px, click three rows in turn | Each shows in the pane, no dialog; the address changes each time | US1-1, FR-006 |
| 2 | Open a prompt with `[AUDIENCE]` and `{TONE}`, fill one, Copy, paste | Filled value substituted, the other token unchanged | US1-3, FR-008 |
| 3 | Back twice, Forward once, then reload | Selections follow; reload keeps the last one | US2-2, US2-3 |
| 4 | Open `/prompts/999999`, the read-shared prompt as a user without access, the trashed prompt, and `/prompts/abc` | Same not-found state each time; compare the page source and status in dev tools | US2-4, FR-020 |
| 5 | Copy a `/favorites/prompts/{id}` address into a new tab | Favourites view, same prompt | US2-5 |
| 6 | Sign out, open a prompt address, sign in (also with 2FA) | Lands on that prompt | US2-6 |
| 7 | Edit the sign-in address to `?next=//example.com` and `?next=/admin/users`, sign in | Lands on `/` | US2-7, FR-022a |
| 8 | Keyboard only: Tab to the list, Down three times, Enter, fill a field, Copy, Escape | Pane follows, focus always visible, back on the row | US3 |
| 9 | Hold Down over 20 rows, release | Pane shows the last row only | US3-5, FR-014 |
| 10 | Load More with a prompt open; change filters so its row disappears | Pane unchanged; highlight returns when the row is loaded | FR-005 |
| 11 | At 390 px: scroll, open a prompt, Copy, Back (on-screen and browser) | Full screen, then the same scroll position; no sideways scroll | US4 |
| 12 | Resize across 1024 px with a prompt open | Two panes and full screen swap without losing it | US4-6 |
| 13 | Arrow onto a skill row; press Enter; close | Skill summary, then today's skill view, then the list with the prior selection | US6 |
| 14 | Move the open prompt to Trash, then Undo | Pane shows nothing selected, address is the view's; Undo brings the row back | US1-5 |
| 15 | Read-only shared prompt | No Edit, Share, Move to Trash or favourite toggle | Edge cases |
| 16 | Go offline, reload a visited prompt address, then an unvisited one | Visited shows from cache; unvisited shows not-found with the offline banner | R10 |
| 17 | Repeat 1, 11 and 13 in dark mode and in French | Both themes legible; all new text translated | FR-040 |
