<!-- SPDX-License-Identifier: MPL-2.0 -->

# Data Model: Library as a List with a Reading Pane

No database change and no migration. The feature adds client-side state and one read-only response field.

## Prompt address (client and server)

| Field | Type | Rule |
| --- | --- | --- |
| `view` | `'library' \| 'favorites' \| 'shared'` | From the path prefix: none, `/favorites`, `/shared`. The Skills view has no prompt addresses. |
| `ref` | string | The raw last path segment. Valid when it matches `^[1-9][0-9]{0,17}$`; otherwise the address is treated as not found without a request. |

Path forms: `/prompts/{ref}`, `/favorites/prompts/{ref}`, `/shared/prompts/{ref}`. The view address with no selection is `/`, `/favorites`, `/shared` or `/skills`.

## Selection (client, `app/library-selection.ts`)

| Field | Type | Notes |
| --- | --- | --- |
| `view` | `LibraryView` | Fixed for the page load (the view is a full page). |
| `ref` | `string \| null` | `null` means nothing selected. |
| `kind` | `'prompt' \| 'skill-summary' \| null` | `skill-summary` only for keyboard selection on a skill row (FR-038); never in the address. |
| `paneState` | see below | What the pane shows. |

History entry state: `{ pv: 'selection', ref: string | null }`. The address is the source of truth on `popstate`; the state object only marks entries this module created.

### Pane states

```text
empty-library      list has no items in this view (pane hidden at desktop, list shows the empty state)
nothing-selected   ref = null, desktop width
loading            fetch in flight for the current paneToken
ready              prompt loaded; fields reset
skill-summary      keyboard selection on a skill row
not-found          invalid ref, or API 404 for the current paneToken
offline-not-found  network failure with no cached response (not-found copy plus the offline banner)
```

Transitions:

```text
nothing-selected --select(ref)--> loading --200--> ready
                                         --404 / invalid / offline miss--> not-found
ready --select(other)--> loading          (previous fetch aborted, its result dropped)
ready --Move to Trash confirmed--> nothing-selected (address replaced with the view address)
any --popstate--> state derived from the address
any (below lg) --Back--> list (ref = null, saved scroll restored)
```

## Placeholder values (client, transient)

`Map<rawToken, string>`, keyed by the raw token (`[NAME]` or `{NAME}`), one entry per distinct token. Cleared on every selection change. Never stored or sent.

## List row view model (client, `app/list-row.ts`)

Built from the existing `ItemResponse` in `promptCache`; no new list fields.

| Row element | Source |
| --- | --- |
| Title | `title` |
| Favourite star (only when set) | `favorite` |
| Date | `updated_at`, formatted: today, else day and month, else day, month and year |
| Skill marker (first) | `item_type === 'skill'` |
| Category chip | `category` (omitted when empty) |
| Tags | first three of `tags`, then `+N` |
| Link target | prompt address for the current view; skills: none (button) |

## API response change

`GET /api/prompts/{id}` gains one field, in authenticated mode only:

| Field | Type | Notes |
| --- | --- | --- |
| `owner_name` | string | Owner's display name, else username. Omitted when `AUTH_ENABLED=false`. |

All other fields used by the pane already exist: `title`, `prompt`, `category`, `tags`, `favorite`, `updated_at`, `semantic_version`, `permission`, `item_type`, and `skill` for skills.
