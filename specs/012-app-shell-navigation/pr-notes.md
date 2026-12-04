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
