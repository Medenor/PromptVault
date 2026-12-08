<!-- SPDX-License-Identifier: MPL-2.0 -->

# Research: Library as a List with a Reading Pane

Decisions for [spec.md](spec.md), based on the code at `284fb07` and the agreed [mockup](mockup/library-reading-pane.html).

## R1. Prompt address shape

- **Decision**: `/prompts/{ref}` for the Library view, `/favorites/prompts/{ref}` and `/shared/prompts/{ref}` for the other prompt views. The Skills view has no prompt addresses (skills get none until #155). `{ref}` is a plain path segment, read as a string.
- **Rationale**: The view stays in the path, the same way the four views already are (`/`, `/favorites`, `/shared`, `/skills`), so FR-015 needs no query string, and the server already renders one page per view. Reading `{ref}` as a string keeps a malformed id from turning into a FastAPI 422, which would differ from the valid-id response (FR-020).
- **Alternatives**: `?prompt=42` on the view address (works, but reads worse as a link and mixes with the existing `?new=` and `?open=trash` one-shot parameters); `/p/42` with the view in the history state only (a copied link would lose the view, breaking acceptance scenario US2-5).

## R2. Server behaviour for a prompt address (no existence leak)

- **Decision**: The three routes call the existing `_library_page(request, view)` and add only the raw `ref` string to the template context, which writes it to `data-selected-ref` on `<main>`. The server never looks the prompt up for this page. The client validates `ref` (`^[1-9][0-9]{0,17}$`), then calls `GET /api/prompts/{id}`, which already returns the same 404 for unknown, forbidden and trashed prompts (`prompts_crud_router.get_prompt`, `PromptRepository` active-only queries).
- **Rationale**: The HTML response is byte-identical for every `ref` apart from the echoed attribute, and its status is always 200, so neither content nor status distinguishes the cases. The one API call reuses the existing access rules (FR-021) with no new permission code.
- **Alternatives**: Server-side lookup with a 404 page (leaks through status, and duplicates `effective_permission` in a page route); a server-rendered pane (a second rendering path for prompt content).
- **Escaping**: `ref` is written through Jinja autoescaping and capped at 64 characters before rendering; longer values render as an empty attribute, which the client treats as not found.

## R3. Sign-in return address

- **Decision**: When `_library_page` redirects a signed-out visitor, it appends `?next=<path>` built from `request.url.path` only, and only when the path passes the server allow-list. The client reads `next` in `auth.ts` and every post-sign-in redirect (password login, two-factor step, enforced 2FA enrolment, registration) goes through one helper, `safeReturnPath(raw): string`, which returns the value only when it matches the same allow-list, else `/`. The client-side 401 handlers (`utils/api.ts`, `app/index.ts`, `utils/auth-nav.ts`, `utils/secondary-nav.ts`) pass the current library path the same way.
- **Allow-list**: `^/(favorites|shared|skills)?$` or `^/((favorites|shared)/)?prompts/[1-9][0-9]{0,17}$`, matched against the decoded value, which must also start with a single `/` and contain no `\`, `//`, scheme, host, query or fragment. Anything else falls back to `/` (FR-022a).
- **Rationale**: One allow-list in two places (Python and TypeScript, tested with the same case table) closes open-redirect variants such as `//evil.example`, `/\evil.example`, `%2F%2Fevil.example` and `javascript:`.
- **Alternatives**: Store the return address in a cookie (more state, same validation need); accept any same-origin path (would let `next` point at admin or export pages, which is outside the spec).

## R4. Selection state and browser history

- **Decision**: A new `app/library-selection.ts` owns the selection: it parses and builds addresses, and is the only module that calls `history.pushState` or `replaceState` for selections. State entries carry `{ pv: 'selection', ref: string | null }`. Click, tap and Enter push; Up and Down replace (FR-017, FR-018); delete replaces with the view address (FR-012). The existing `popstate` listener in `app/index.ts` keeps its order: close the version history modal, then the editor; only when neither is open does it call `syncSelectionFromLocation()`.
- **Rationale**: The editor and version history already push same-URL entries and rely on Back to close them. Checking them first keeps that behaviour, and the selection reads the address rather than the state object, so entries created by older code still restore correctly.
- **Alternatives**: A router library (a new dependency for four routes); hash-based addresses (breaks the server-rendered view per path).

## R5. Stale responses for fast selection changes

- **Decision**: The pane loader keeps a `paneToken` counter and an `AbortController`. Each selection increments the token and aborts the previous fetch; a response whose token no longer matches is dropped (FR-014). Keyboard moves wait 120 ms of quiet before fetching; the row highlight and the announcement update immediately.
- **Rationale**: Same pattern as `requestToken` in `prompt-list.ts` (#137), so the two lifecycles read alike. The short debounce keeps a held arrow key from firing one request per row.
- **Alternatives**: No debounce (correct but chatty); cache-only rendering from `promptCache` (list payloads are complete for prompts today, but a deep link to an item outside the loaded page still needs a fetch, so one path is simpler).

## R6. List rows and their semantics

- **Decision**: Each row is an `<li>` holding the bulk checkbox and one `<a>` that covers the rest of the row, whose `href` is the prompt address. The open row's link carries `aria-current="true"`. Rows use a roving `tabindex` (only the open or last-focused link is in the tab order); Up and Down move between links. Skill rows render the same shape with a `<button>` instead of a link, since skills have no address.
- **Rationale**: Real links give middle-click, "open in new tab" and copy-link for free and match FR-015. A `listbox` with checkboxes inside options is invalid ARIA (interactive content in an option), which the axe checks in `tests/accessibility` would flag.
- **Alternatives**: `role="listbox"` with `aria-selected` (invalid with nested checkboxes); `role="grid"` (heavier keyboard contract than the spec asks for).
- **Search snippet**: today's cards show a full-text match snippet in search results (008, US2). Rows keep it as an optional third line, only in search results with a content match. It is search context, not the body; FR-002 now allows it explicitly (analysis I3, 2026-12-08).
- **Existing behaviour kept**: the type-ahead in `keyboard-nav.ts` (jump by first letters) now focuses row links instead of checkboxes; `/` and Ctrl/Cmd+K still focus search; `?` still opens shortcut help, whose text gains the new keys (FR-028).

## R7. Pane content and placeholders

- **Decision**: `app/reading-pane.ts` renders with `textContent` and DOM nodes only. The content is split on the tokens found by `utils/placeholders.ts` (`detectPlaceholders`), and each token becomes a `<mark>` with a data attribute; typing in a field updates every matching `<mark>` (open: amber, filled: blue, FR-045). Copy calls `substitutePlaceholders` and the existing clipboard path from `prompt-crud.ts`, so success, failure and fallback behaviour match today (FR-008, FR-009). Fields reset when the selection changes.
- **Rationale**: No `innerHTML` with user content (constitution, Security & Quality Standards), and one substitution function for both the preview and the copied text, so they cannot drift.
- **Retired**: the library no longer calls `openPlaceholderForm`. It stays exported only if another caller still needs it (to confirm in tasks); otherwise it is removed with its test.

## R8. Layout and breakpoints

- **Decision**:
  - From 1280 px (`xl`): filter sidebar, list column (400 px), pane. The sidebar changes from `md:block` to `xl:block`.
  - From 1024 to 1279 px (`lg`): list column with a toolbar (search, Category and Tags disclosures that host the existing `-mobile` category and tag lists, Type select), then the pane.
  - Below 1024 px: today's Filters sheet; list full width; selecting opens the pane full screen. While it is open the shell header is hidden and the pane shows its own Back bar, and Copy is pinned to the bottom (FR-048).
  - List and pane each scroll inside a container sized to `100dvh` minus the header from `lg`; below `lg` the window scrolls, and the list's `scrollY` is saved before opening and restored on Back (FR-030).
- **Rationale**: Matches the agreed mockup decisions 2 and 6 and reuses the filter list instances rather than adding a third copy.
- **Alternatives**: Collapsible sidebar at `lg` (a third pattern for the same filters).

## R9. Swipe gestures and pull-to-refresh

- **Decision**: Keep both below `lg`. Swipe left on a row opens the Move to Trash confirmation, swipe right opens Edit, as on today's cards. Pull-to-refresh stays on the list. The pane has no swipe gestures.
- **Rationale**: `gestures.ts` already guarantees visible equivalents for every gesture, now in the pane menu.

## R10. Offline (service worker)

- **Decision**: Navigations stay network-first. When the network fails and the exact prompt address is not cached, `sw.ts` falls back to the cached view page (`/`, `/favorites` or `/shared`). The client then loads the prompt from the cached API response if there is one, or shows the not-found state with the existing offline banner.
- **Rationale**: Without the fallback, every prompt address would need its own cached HTML. Precaching stays as it is.

## R11. Owner in the pane

- **Decision**: Add `owner_name` (the owner's display name, else username) to the single-prompt response in authenticated mode only. List payloads do not change.
- **Rationale**: FR-007 asks for the owner and the payload has only `user_id`. A viewer with access can already see who shared it with them in the sharing dialog, so this exposes nothing new.
- **Alternatives**: A second call to a users endpoint (admin-only today).

## R12. What happens to existing card code

- **Decision**: `prompt-card.ts` is replaced by `app/list-row.ts`; `skills/skill-card.ts` loses its grid card and keeps the type badge, now used by rows. The "Read more" control, the per-card action buttons and the card grid styles go (FR-039). Edit, Copy+Version, History, Share and Move to Trash call the same handlers through `setPromptElementHandlers`, renamed to `setItemActionHandlers`.
- **Rationale**: One place renders each piece of a prompt.

## R13. Tests

- **Decision**:
  - **Pytest**: page routes (status, identical body for unknown, forbidden, trashed and malformed refs, apart from the echoed attribute), the `next` redirect and allow-list table, `owner_name` in both auth modes. Template snapshots are regenerated after the frontend build (see `docs/agents/testing.md`).
  - **Vitest**: `library-selection.ts` (parse, build, push/replace rules, popstate with modals open), `reading-pane.ts` (rendering, placeholder preview, stale-response drop, permission-gated menu), `list-row.ts`, `safeReturnPath`.
  - **Playwright** (`tests/e2e`): selection and Back/Forward, reload, deep link outside the first page, 390 px flow with no horizontal scroll, keyboard-only copy, Load More with the pane open, skill rows. `tests/accessibility`: axe on the list, pane and each state, light and dark.
- **Rationale**: Covers every acceptance scenario at the cheapest level that proves it, and keeps both coverage gates at 85%.
