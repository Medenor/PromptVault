<!-- SPDX-License-Identifier: MPL-2.0 -->

# Validation Quickstart — Trash

## Setup

Use Python 3.14+, the repository prerequisites in [development docs](../../docs/DEVELOPMENT.md) and disposable SQLite and PostgreSQL databases. Seed two owners, an admin, a grantee, a versioned and shared prompt, a skill package with files, and a second active prompt. Start the app with `make dev`.

## Validation After Implementation

| Scenario | Expected result |
| --- | --- |
| Delete and Undo a prompt and a skill | Both vanish from applicable browse, search, FTS, favourites and shared views. Direct details, history and skill file access return 404. One Undo per action restores the original IDs, versions, metadata, sharing and skill files. |
| Delete and Undo a bulk selection | One Undo restores every selected item. An invalid selection leaves all items active. A stale operation cannot restore targets from a later delete. In anonymous mode, a second browser session cannot redeem a copied operation ID. |
| Use Trash as owner, grantee and admin | Each owner sees their own entries, administrators see all, and former grantees cannot inspect or mutate entries they do not own. With `AUTH_ENABLED=false`, any caller sees every entry, including items trashed by admin-bypass bulk delete. |
| Change taxonomy while items are in Trash | Tag and category counts ignore trashed items. Deleting a category used only by a trashed prompt succeeds, and the restored prompt has no category. Merging a tag re-points the trashed prompt to the merge target. |
| Delete permanently from Trash | A four-version fixture displays four versions lost. Cancel preserves it. Confirm removes it and records destruction of any grants. If another action restores and trashes the item again before confirmation, the old confirmation fails and the new entry remains recoverable. |
| Run a scheduled cleanup test with a fixed clock | Keep items younger than 30 days, purge those at or beyond 30 days (including exactly 30 days on SQLite), verify that no versions, branches, shares, skill files or skill packages remain for purged items, and verify audit records and idempotent retry. Seed more eligible items than one batch and verify a single successful run drains them all. Interrupt audit publication after commit and verify recovery preserves one logical event per action and type. |
| Exercise Replace and Merge | Successful Replace preserves displaced prompt history in Trash and leaves skills untouched. Inject failure after staging and check rollback. Merge imports a title found only in Trash. |
| Back up and restore into a disposable database | Active prompts and skills remain usable, backed-up search works, and trashed rows, dependents and their `trash_operations` rows are absent. Verify source Trash and restore compatibility for older archives. |
| Upgrade an existing database | Existing items stay active, their versions remain accessible, and the migration works on both engines. |
| Switch across all four locales | Verify Trash labels, Undo, the countdown, version-count confirmation and audit labels. |

Run `make test` and `make lint`. Run `make test-postgres` against a disposable configured database only, since the target resets its schema. For the scheduler startup change, run a Compose smoke test using a scratch copy of `docker-compose.yml` with every `container_name` renamed (the originals `promptvault-web`, `promptvault-db`, `promptvault-redis` and `promptvault-docs` belong to production), its own `-p` project name, ports, networks, database and volumes, as required by `docs/agents/git-and-docker-safety.md`. Verify job registration, one purge run and clean scheduler shutdown in supported auth modes. Use the [contract](contracts/trash.md) and the [data model](data-model.md) for precise assertions.
