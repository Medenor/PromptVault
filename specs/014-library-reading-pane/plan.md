<!-- SPDX-License-Identifier: MPL-2.0 -->

# Implementation Plan — Library as a List with a Reading Pane, and a URL per Prompt

**Branch** `Medenor/feat-library-as-a-list-with-a-reading-pane-and-a` · **Date** 2026-12-08 · [Feature specification](spec.md) · [Agreed mockup](mockup/library-reading-pane.html)

## Summary

Replace the library's card grid with a list of two-line rows and a reading pane, and give each prompt an address. Three thin page routes render the existing library page with the requested prompt reference; the client validates it, loads the prompt through the existing access-checked API and owns selection, history and the pane. Sign-in gains a validated return address. No database change.

## Technical Context

| Area | Project context |
| --- | --- |
| Language | Python 3.14+, TypeScript |
| Dependencies | Existing FastAPI, Jinja2, Vite, Tailwind v4, i18next; no new runtime dependency |
| Storage | None changed (SQLite and PostgreSQL untouched; no migration) |
| Validation | Pytest, Vitest, Playwright e2e and accessibility (axe) projects |
| Platform | Self-hosted web app, optional authentication, PWA with a service worker |
| Scope | Library page (four views), sign-in redirects, one API field, four locales, docs portal library page |
| Performance | Pane opens from the list without a full reload; one prompt request per settled selection (120 ms debounce on keyboard moves, earlier requests aborted); no added request for list rendering |
| Constraints | No existence leak on prompt addresses; no horizontal scroll at 390 px; WCAG 2.2 AA; light and dark parity |

No open questions remain; decisions are in [research.md](research.md).

## Constitution Check

| Principle | Design gate | Status |
| --- | --- | --- |
| I. Layering | Page routes stay in the web layer and call the existing `_library_page`; they do no data access. `owner_name` is added in the existing response builder from the already-loaded relationship. | Pass |
| II. Coverage | Tests listed per slice in research R13, written with each slice; both 85% gates kept. | Pass |
| III. Security | Prompt pages reuse the session check of `_library_page`; access to content stays behind `GET /api/prompts/{id}` and `effective_permission`. Return address is allow-listed on both sides (contracts §2). No mutating endpoint added. | Pass |
| IV. TypeScript only | New modules under `src/web/static/ts/app/`; typed `t()` keys in all four locales; no `innerHTML` with user content (R7). | Pass |
| V. Persistence | No storage change. | Pass (n/a) |
| Development workflow | Spec first (done), design gate met (FR-041), Makefile targets, isolated scratch database for manual checks. | Pass |
| Branch naming | Orca-managed branch allowed by constitution 1.1.0 Development Workflow 1: `.specify/feature.json` points to `specs/014-library-reading-pane` and the spec header names the branch. | Pass |

Re-checked after Phase 1: the contracts add no endpoint that mutates data and no new trust boundary beyond the return address, which is covered. No exception needed.

## Project Structure

| Area | Files |
| --- | --- |
| Page routes and sign-in return | `src/web/app.py` (`_library_page`, three new routes), new `src/web/return_path.py` (allow-list), `src/web/templates/index.html`, `src/web/templates/macros/index_prompt_list.html`, `index_sidebar.html`, `index_mobile_drawer.html` |
| API | `src/web/routers/prompts_shared.py` (`owner_name`), `src/web/static/ts/types/api/` |
| Selection and pane | new `src/web/static/ts/app/library-selection.ts`, `reading-pane.ts`, `list-row.ts`, `filters-toolbar.ts`; changed `app/index.ts`, `prompt-list.ts`, `keyboard-nav.ts`, `prompt-crud.ts`, `bulk-actions.ts`, `library-view.ts`, `skills/skill-card.ts`, `gestures.ts` wiring; removed `app/prompt-card.ts` |
| Sign-in | `src/web/static/ts/auth.ts`, `utils/api.ts`, `utils/auth-nav.ts`, `utils/secondary-nav.ts`, new `utils/return-path.ts` |
| Offline | `src/web/static/ts/sw.ts` (prompt-address fallback) |
| Styles and copy | `src/web/static/css/`, `src/web/static/locales/{en,fr,es,de}.json` |
| Tests | `tests/` (routes, return path, response field, snapshots), Vitest beside the modules, `tests/e2e/library-reading-pane.spec.ts`, `tests/accessibility/library-reading-pane.spec.ts`, updates to card-based e2e specs |
| Docs | `docs-portal/` library pages in four locales, `docs/DESIGN.md` layout section (list and pane replace the card grid) |

## Implementation Sequence

1. **Addresses and sign-in return** (US2 core): page routes with `data-selected-ref`, the shared allow-list in Python and TypeScript, `next` on redirects, every post-sign-in redirect through `safeReturnPath`. Tests: identical bodies across ref cases, the allow-list table, 2FA and enrolment paths.
2. **Selection controller** (US2): `library-selection.ts` with parse, build, push and replace rules, and the `popstate` order with the editor and version history. Vitest covers it before any UI exists.
3. **List rows** (US1, US6): `list-row.ts` replaces the card grid; roving focus, bulk checkbox, skill rows as buttons, highlight after every render and Load More, search snippet line. Update the card-based e2e specs.
4. **Reading pane** (US1): `reading-pane.ts` with states, stale-response guard, permission-gated header and menu, placeholder panel with live preview, Copy through the existing clipboard path, Edit/History/Share/Move to Trash wiring, `owner_name`. Remove "Read more" and the library's placeholder dialog.
5. **Keyboard and accessibility** (US3): Up/Down/Home/End, Enter, Escape, announcements, shortcut help text, axe suite.
6. **Responsive layout** (US4): `xl` sidebar, `lg` toolbar (`filters-toolbar.ts`), full-screen pane below `lg` with Back bar, pinned Copy, scroll restore, swipe wiring on rows.
7. **Empty and not-found states** (US5), offline fallback in `sw.ts`, translations in four locales.
8. **Docs and validation**: docs portal and `DESIGN.md` updates, run [quickstart.md](quickstart.md), lint and both coverage gates.

Slices 1 and 2 have no visible change and can merge behind the existing grid; slices 3 and 4 switch the library together, since the pane is the only way to read a prompt once cards go.

## Risks

| Risk | Mitigation |
| --- | --- |
| History entries from the editor and version history interleave with selections | One `popstate` handler with a fixed order; selection reads the address, not the state (R4); Vitest cases with modals open. |
| Open redirect through `next` | Same allow-list and case table on both sides; reject before decoding twice; e2e cases for `//`, `/\`, encoded forms. |
| Card-based e2e and snapshot tests break broadly | Update them in slice 3, not after; regenerate snapshots once per template change. |
| Hidden shell header below `lg` hides the offline banner | The pane's Back bar repeats the offline state when offline. |
| Search snippet read as body text in rows | Shown only in search results with a content match, as allowed by FR-002. |

## Design Artifacts

- [Research and decisions](research.md)
- [Data model](data-model.md)
- [Routes, sign-in return and API contract](contracts/routes-and-api.md)
- [List, pane and keyboard contract](contracts/ui-behaviour.md)
- [Validation guide](quickstart.md)
