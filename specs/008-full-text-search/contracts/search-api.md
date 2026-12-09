# Contract: `GET /api/prompts/search` (ranked full-text search)

Extends the existing search endpoint (`src/web/routers/prompts_search_router.py`). **Backward-compatible**: all existing params and the flat response envelope from spec 005 are unchanged; ranking is on by default and one optional field is added to each result.

Visibility follows spec 005 and spec 007: with authentication enabled an unauthenticated caller gets an empty page, an administrator searches everything and any other user searches the prompts they own, those shared with them and legacy-public prompts. Trashed items (spec 013) are never matched. A stale or invalid credential returns `401`.

## Request

| Param | Type | Default | Change | Notes |
|-------|------|---------|--------|-------|
| `search` | string | `""` | — | full-text query; supports `"quoted phrases"` |
| `category` | string | `""` | — | unchanged filter |
| `tag` | string | `""` | — | unchanged filter |
| `favorites` | bool | `false` | — | unchanged; `401` without auth when authentication is enabled |
| `case_sensitive` | bool | `false` | changed in 1.19.0 | `true` keeps the full-text match but narrows hits to whole words with the same capitalization (no snippet). It no longer means substring matching |
| `partial` | bool | `false` | **NEW** (1.19.0) | `true` matches the whole query as a literal substring anywhere in title, prompt or note (no ranking, no snippet, ordered by `updated_at desc`); combines with `case_sensitive` |
| `ranked` | bool | `true` | **NEW** | `false` orders by `updated_at desc, created_at desc` instead of relevance; the set of matches is unchanged |
| `page` | int | `1` | — | 1-indexed; values below 1 become 1 |
| `limit` | int | `50` | — | clamped to 100; values below 1 become 50 |
| `filter` | string | none | spec 007 | `shared-with-me` narrows to explicit grants |
| `item_type` | string | `all` | spec 011 | `all`, `prompt` or `skill` |

## Response `200`

Existing pagination envelope. Each prompt in `prompts` gains **one optional field**:

```jsonc
{
  "prompts": {
    "42": {
      "id": 42,
      "title": "Python code review checklist",
      "prompt": "...",
      "note": "...",
      "category": "Engineering",
      "tags": ["python", "review"],
      "favorite": false,
      "created_at": "...",
      "updated_at": "...",
      "match_context": "…follows the [[MATCH]]python[[/MATCH]] style guide…"  // NEW, optional
    }
  },
  "page": 1,
  "limit": 50,
  "total_pages": 1,
  "total_count": 3,
  "has_next": false,
  "has_previous": false
}
```

The pagination fields are top-level siblings of `prompts` (the flat envelope of spec 005); there is no nested `pagination` object. Prompt objects also carry the per-viewer fields from spec 007 (`shared`, `legacy_public`, `permission`) and `item_type`; the example shows only the search-relevant ones.
### `match_context`
- Present when the engine produced a body or note snippet; the key is omitted (not `null`) for title-only matches and when `ranked=false`, `case_sensitive=true` or `partial=true`.
- Contains `[[MATCH]]…[[/MATCH]]` sentinels, **not** HTML. The client escapes the string, then replaces sentinels with `<mark>` (safe-render contract, FR-007).

## Ordering contract
- `ranked=true` (default) + no explicit sort → results ordered by relevance (title > body > note), tiebroken by `id` for stable pagination (FR-004/FR-014).
- No explicit sort option exists in the API or the UI, so relevance is the only default ordering; the API's override is `ranked=false`. (FR-004's "explicit sort wins" is therefore vacuous today.)
- `ranked=false` or `partial=true` → `updated_at desc, created_at desc` ordering (FR-009). `case_sensitive=true` alone keeps relevance ordering over the narrowed hits.

## Consistency & error contract
- `total_count` reflects the **same** predicate as the returned list (FR-008): rows, snippets and total come from one `search_page()` call.
- `case_sensitive=true` narrowing is applied to the full set of hits before `OFFSET`/`LIMIT` (the narrowing runs in Python on the index hits, then the page is sliced), so paginated results and `total_count` stay consistent under case-sensitive mode (FR-014).
- A query the FTS parser cannot interpret MUST NOT 4xx/5xx on account of FTS: the server sanitizes and, if needed, falls back to substring — returning `200` with results (FR-010/FR-011).
- Existing error behaviors (e.g. `401` for `favorites` without auth when auth enabled) are unchanged.
- A bare multi-word query is OR-joined, with all-word matches ranked above partial ones (FR-003).

## Repository contract (`PromptRepository`)

```python
class SearchPage(NamedTuple):
    items: list[tuple[Prompt, str | None]]
    total: int

def search_page(self, query=None, category=None, tags=None, favorite=None,
                limit=None, offset=0, case_sensitive=False,
                visible_to_user_id=None, shared_only=False, ranked=True,
                item_type=None, partial=False) -> SearchPage: ...
def search(self, ...same arguments...) -> list[tuple[Prompt, str | None]]: ...
def count(self, query=None, category=None, tags=None, favorite=None,
          case_sensitive=False, visible_to_user_id=None, shared_only=False,
          ranked=True, item_type=None, partial=False) -> int: ...
```

- The router calls `search_page()`, which returns one page and the total from a single criteria set and a single full-text lookup/fallback decision, so rows, snippets and total cannot disagree. `search()` and `count()` delegate to the same internal `_search_page()`.
- Each item is `(Prompt, match_context)`. The second element is the snippet, populated on the ranked FTS path and `None` on the fallback, non-ranked, case-sensitive and partial paths. There is no dual return type.
- `count()` mirrors `search()`'s predicate exactly because both share `_search_page()`.
- The FTS branch or substring fallback is chosen from `active_dialect(session)` (`src/db/search/fts.py`), `partial`, and whether the sanitized query is empty or the engine raised an operational/parse error (PostgreSQL runs the lookup in a SAVEPOINT so the fallback can still run).
