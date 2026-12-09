<!-- SPDX-License-Identifier: MPL-2.0 -->

# Contract: Page Routes, Sign-in Return and API

## 1. Prompt page routes (new)

| Method | Path | View | Notes |
| --- | --- | --- | --- |
| GET | `/prompts/{ref}` | library | |
| GET | `/favorites/prompts/{ref}` | favorites | |
| GET | `/shared/prompts/{ref}` | shared | Anonymous mode: 302 to `/prompts/{ref}`, like `/shared` redirects to `/`. |

`{ref}` is any single path segment (string). The handler never queries the prompt.

**Signed in (or anonymous mode)**: 200, `text/html`, the same `index.html` as the view's page, with `data-library-view="<view>"` and `data-selected-ref="<ref>"` on `<main id="main-content">`. `ref` is autoescaped; a value longer than 64 characters is rendered as `""`.

**Invariant (FR-020)**: for one view, the bodies for any two refs differ only in the `data-selected-ref` value, whatever the prompt's existence, ownership or Trash state. Status is always 200.

**Signed out, auth enabled**: 302 to `/auth/login?next=<encoded path>` (no-cache headers and cookie clearing as `_library_page` does today). `next` is added only when the path passes the allow-list in §2; the view pages `/favorites`, `/shared` and `/skills` gain it too, `/` does not need it.

Existing routes `/`, `/favorites`, `/shared`, `/skills` are unchanged apart from the `next` parameter.

## 2. Sign-in return address

Allow-list, applied identically in Python (page redirect) and TypeScript (`safeReturnPath`, after sign-in):

```text
^/(favorites|shared|skills)?$
^/((favorites|shared)/)?prompts/[1-9][0-9]{0,17}$
```

The value is URL-decoded once (by the query parser, never again), then must match one pattern in full. Rejected (fall back to `/`): absolute URLs, `//host`, `/\host`, encoded forms of those, any `:` or `?` or `#`, `..`, admin, settings and export pages, empty values.

Post-sign-in redirects that MUST use it: password login, two-factor login step, enforced two-factor enrolment, registration. Client-side redirects to the sign-in page on 401 (`utils/api.ts`, `app/index.ts`, `utils/secondary-nav.ts`) MUST pass `next=<location.pathname>` when the current path passes the allow-list. The log-out redirect in `utils/auth-nav.ts` deliberately goes to plain `/auth/login`. A visitor who already has a valid session and opens `/auth/login?next=<allowed path>` is redirected to that path.

## 3. `GET /api/prompts/{id}` (changed)

Unchanged: 404 with the same body shape for unknown, forbidden and trashed prompts; 422 for a non-integer id (the client never sends one, see §4).

Added, authenticated mode only:

```json
{ "owner_name": "Ada Lovelace" }
```

Display name when set, else username. Absent in anonymous mode.

## 4. Client contract: address handling

| Input | Request | Pane |
| --- | --- | --- |
| `ref` matches `^[1-9][0-9]{0,17}$` | `GET /api/prompts/{ref}` | ready, or not-found on 404 |
| anything else, including `""` | none | not-found |
| network failure, no cached response | the request | not-found with the offline banner |

A `ref` returning a skill (`item_type: "skill"`) shows not-found too: skills have no address in this feature.

## 5. Pane actions and permissions

Same gating as today's card (`prompt-card.ts`), keyed on `permission` (absent in anonymous mode means everything is allowed):

| Action | owner | edit | read |
| --- | --- | --- | --- |
| Copy, placeholder fields | yes | yes | yes |
| Favourite toggle | yes | no | no |
| Edit | yes | yes | no |
| Copy+Version | yes | yes | yes |
| History | yes | yes | yes |
| Share | yes | no | no |
| Move to Trash | yes | no | no |

Edit, History and Share open today's editor, version history and share dialogs. Move to Trash uses today's confirmation and Undo notification.
