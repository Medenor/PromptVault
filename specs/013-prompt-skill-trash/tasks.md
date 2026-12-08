<!-- SPDX-License-Identifier: MPL-2.0 -->

# Tasks — Trash for Prompts and Skills with Undo

**Input** — [Spec](spec.md), [plan](plan.md), [research](research.md), [data model](data-model.md), [contract](contracts/trash.md) and [validation guide](quickstart.md).

**Format** — IDs are sequential. [P] marks tasks that can run concurrently once their prerequisites are available. [US1]–[US3] identify story tasks. Test tasks implement the spec's acceptance scenarios and the repository's coverage requirements. Add them before or alongside implementation.

## Phase 1 — Setup

- [ ] T001 Confirm the isolated SQLite and PostgreSQL test fixtures and baseline migration, skill backup and Replace-lock tests in `tests/conftest_db.py`, `tests/integration/test_skill_migration.py`, `tests/integration/test_skill_backup_roundtrip.py` and `tests/integration/test_replace_lock_postgres.py`.

## Phase 2 — Shared foundation

- [ ] T002 [P] Add a migration regression in `tests/integration/test_trash_migration.py` for pre-existing prompts, skill packages, versions and grants on both engines.
- [ ] T003 Add the nullable UTC deletion timestamp, operation ID and purge index in `src/db/models/prompt.py`, the `trash_operations` table (nullable `actor_user_id`, nullable `session_binding_digest`, target IDs, state) in `src/db/models/trash_operation.py`, and a new revision in `alembic/versions/`. Use portable expressions per FR-013 and verify existing rows remain active. Store `trashed_at` as UTC and treat naive SQLite values as UTC on read.
- [ ] T004 Add active and explicit Trash query paths and transaction-scoped state transitions in `src/db/repositories/prompt_repository.py`. Guard changes against stale state, support bounded candidate selection, and leave commits to the caller.
- [ ] T005 Add shared lifecycle service entry points for actor-scoped Trash and restore in `src/services/trash_service.py`. Preserve the existing mutation permissions and the anonymous-mode network-exposure guard, and treat an anonymous caller (actor `None`) as administrator-equivalent for Trash. Persist operations in `trash_operations`, not `undo_operations`. Invalidate affected cached state. Add a transactional audit record and recoverable publication with stable event IDs in `src/db/models/`, `src/db/repositories/` and `alembic/versions/`.

## Phase 3 — User Story 1 — Delete and immediately undo (P1)

**Independent test** — Delete and undo a shared versioned prompt, a skill with package files and a bulk selection. Verify the same IDs and preserved data come back. While trashed, verify browse and all applicable search and share views omit the items and ordinary item routes return 404.

- [ ] T006 [P] [US1] Add single-delete and bulk-delete API tests for metadata, skill files, permissions, Undo binding, bulk rollback, stale operations, mixed prompt and skill bulk selections, cross-browser rejection of a copied Undo ID in anonymous mode, the session cookie's HttpOnly/SameSite/Secure attributes, and one audit record per move to Trash and per Undo (none for share destruction) in `tests/integration/test_trash_undo.py`.
- [ ] T007 [P] [US1] Add active visibility regressions for owners, admins and grantees, including FTS, fallback, favourites, Shared with me, tag and category counts, orphan-prompt views, tag suggestions, `count_usage`/`delete_if_unused`, version links and skill downloads in `tests/integration/test_trash_visibility.py`.
- [ ] T008 [P] [US1] Add frontend tests for one Undo per delete action, refresh after success, an unavailable Undo message, reading `X-Undo-Operation-Id` from a 204 skill delete through the header-returning helper, and bulk delete handling of the new `operation_id` and the 422 all-or-nothing failure in `src/web/static/ts/app/__tests__/trash-undo.test.ts`.
- [ ] T009 [US1] Apply the active predicate before ranking, paging and counts. Cover browse, keyword and full-text results, favourites, shares, exports and direct prompt, version and skill requests in `src/db/repositories/prompt_repository.py`, `src/db/repositories/sharing_repository.py`, `src/db/repositories/version_repository.py`, `src/db/repositories/tag_repository.py`, `src/db/repositories/category_repository.py`, `src/db/search/fts.py`, `src/services/prompt_data_service_db.py`, `src/services/tag_suggestion_service.py`, `src/services/skills/skill_service.py` and `src/web/routers/prompts_versions_router.py`. Move the tag co-occurrence query that `src/web/routers/tags_router.py` runs directly on `Prompt` into `TagRepository`, apply the predicate there, and have the router call the repository (constitution Principle I). Keep category and tag deletes and merges acting on trashed rows too, so restore returns the taxonomy that still exists.
- [ ] T010 [US1] Bind a persisted Undo operation to its actor and entire initial target set in `src/services/trash_service.py` and the `trash_operations` repository. Match target operation IDs and restore atomically. Issue and read the anonymous browser-session cookie (opaque, HttpOnly, SameSite=Lax, Secure on HTTPS) through a new dependency in `src/web/dependencies/trash_session.py`, bind anonymous Undo to it, and persist only a digest of its binding. Leave `src/services/undo_service.py` and existing tag and category Undo behaviour unchanged.
- [ ] T011 [US1] Route single and bulk prompt and skill deletion through the shared lifecycle. Return one Undo ID per operation in the `X-Undo-Operation-Id` header and, for bulk delete, `operation_id` in the body. Make bulk delete all-or-nothing, returning 422 with `invalid_ids` per the contract, in `src/web/routers/prompts_crud_router.py`, `src/web/routers/skills_router.py` and `src/services/skills/skill_service.py`.
- [ ] T012 [US1] Expose the actor-bound Undo endpoint with application-standard errors in `src/web/routers/trash_router.py` and register it in `src/web/routing_setup.py`.
- [ ] T013 [US1] Wire Delete and the Undo toast through the existing prompt, bulk and skill UI entry points in `src/web/static/ts/app/` and `src/web/static/ts/skills/skill-detail.ts`. Add a header-returning DELETE helper in `src/web/static/ts/utils/api.ts` for single deletes. Update `src/web/static/ts/app/bulk-actions.ts` and `BulkDeleteResponse` in `src/web/static/ts/types/api/responses.ts` for `operation_id` and the 422 failure, removing the partial-failure branch. Refresh affected active views and add typed strings under `src/web/static/locales/`. Keep the skill Delete control in its current location.

## Phase 4 — User Story 2 — Recover or permanently delete from Trash (P1)

**Independent test** — Seed Trash for two owners. Verify visibility and restoration as owner, grantee and admin. Confirm and cancel permanent deletion of a four-version item, then exercise scheduled cleanup at the 30-day boundary.

- [ ] T014 [P] [US2] Add list, restore and permanent-delete API regressions for access, pagination, version counts, days remaining flooring at zero for entries past 30 days awaiting cleanup, restore alongside a newer active item with the same title, one audit record per restore and per permanent deletion, competing actions, confirmation after restore and re-trash, anonymous-mode access (any caller sees and manages entries trashed by admin-bypass bulk delete), and restore after the item's category or tag was deleted or merged while in Trash in `tests/integration/test_trash_management.py`.
- [ ] T015 [P] [US2] Add scheduler tests for eligibility at exactly 30 days on both SQLite and PostgreSQL (naive SQLite timestamps must not raise or shift), an assertion that no `prompt_versions`, prompt branches, `prompt_shares`, `skill_files` or `skill_packages` rows remain for purged items, retry, re-trash, restore races, more eligible entries than one batch, purge/grant audit events and recovery after interruption between commit and audit publication in `tests/integration/test_trash_purge.py`. Verify audit rollback on a failed mutation and deduplication on publication retry.
- [ ] T016 [P] [US2] Test keyboard-accessible confirmation, version counts, a zero-day countdown, cancellation, stale rows and empty state in `src/web/static/ts/app/__tests__/trash-view.test.ts`.
- [ ] T017 [US2] Implement authorised paged listing and single restore with the deletion date, days remaining and current version count in `src/services/trash_service.py` and `src/web/routers/trash_router.py`.
- [ ] T018 [US2] Implement irreversible removal through Trash only, deleting through `PromptRepository.delete` (ORM cascade) so owned history, package contents and grants are removed on both engines. Require the confirmed operation ID and recheck it in the write transaction. Persist permanent deletion and the #138 grant audit atomically, and publish using stable event IDs in `src/services/trash_service.py`, `src/db/repositories/prompt_repository.py` and `src/web/routers/trash_router.py`.
- [ ] T018a [US2] Keep the existing skill deletion audit event contract and add a field or action that distinguishes a reversible move to Trash from a permanent deletion or purge, in `src/services/skills/skill_service.py` and `src/services/trash_service.py`. Cover it in T014 and T015.
- [ ] T019 [US2] Register daily bounded purge with the existing lifecycle across supported auth modes in `src/scheduler/trash_cleanup.py` and `src/web/startup.py`. Drain all eligible entries at a fixed UTC run-start cutoff using stable ordered batches, deleting each item through the ORM path from T018, never a Core `DELETE`. Recheck the cutoff and operation ID at write time and resume pending audit publication.
- [ ] T020 [US2] Expose a reachable Trash view and accessible in-app confirmation with the actual version count, submitting the operation ID from the displayed entry and prompting again after a stale confirmation, in `src/web/templates/` and `src/web/static/ts/app/trash-view.ts`. Localise actions, countdowns, errors and audit labels under `src/web/static/locales/`.

## Phase 5 — User Story 3 — Recover prompts replaced by import (P1)

**Independent test** — Replace a shared versioned prompt and restore it from Trash. Inject a failure to verify rollback, then Merge an incoming title found only in Trash. Verify skill packages and pre-existing Trash entries stay intact.

- [ ] T021 [P] [US3] Add Replace and Merge regression cases for atomic rollback, existing Trash, same-title import, skill preservation and deferred grant destruction in `tests/integration/test_trash_import.py`. Extend replacement lock coverage in `tests/integration/test_replace_lock_postgres.py`.
- [ ] T022 [US3] Stage the displaced active prompts and their Trash audit records under the existing Replace lock and write transaction in `src/services/prompt_import_export_service.py` and `src/services/prompt_data_service_db.py`. Preserve grants and baseline backup behaviour. Publish the persisted audit records after commit.
- [ ] T023 [US3] Apply active-only matching in the Merge route through `src/services/prompt_import_export_service.py` and `src/services/prompt_data_service_db.py`. Verify restores leave any newer item intact.

## Phase 6 — Backup policy, docs and release validation

- [ ] T024 [P] Add cross-engine backup preview and restore regressions in `tests/integration/test_trash_backup_roundtrip.py` for excluded contents and dependents, FTS, binary skill files, legacy archives, and safe failure. Exercise manual, scheduled and pre-operation backup entry points.
- [ ] T025 [P] Update deletion, retention, recovery and backup policy in `docs-portal/docs/user-guide/` and the matching `docs-portal/i18n/` pages for French, Spanish and German.
- [ ] T026 Implement SQLite scratch snapshot filtering, FTS rebuild and final compaction in `src/services/backup_dump_strategy.py`. Verify Trash data and its `trash_operations` rows are absent and the source stays intact.
- [ ] T027 Implement PostgreSQL consistent-snapshot filtering in `src/services/backup_dump_strategy.py`. Export active prompt graph data before post-data constraints, preserve sequence state and validate schema coverage, generated fields and plain-SQL restore.
- [ ] T028 Publish metadata, snapshot-derived counts, encryption and upload only from successfully filtered artifacts. Clean scratch data on failures in `src/services/backup_creation_service.py` and verify compatibility through `src/services/backup_restore_service.py` and `src/services/backup_diff_service.py`.
- [ ] T029 Validate all four locale catalogs in `src/web/static/locales/` and run the [quickstart](quickstart.md), including `make test`, disposable PostgreSQL validation and `make lint` using `Makefile`.
- [ ] T030 Verify purge job registration, one run and clean shutdown in supported auth modes using a scratch Compose configuration based on `docker-compose.yml`. Rename every `container_name` and use a distinct `-p` project, ports, networks, database and volumes, per `docs/agents/git-and-docker-safety.md`.

## Dependencies & Execution Order

- T001 → T002–T005. T002 covers the migration in T003, which supplies the state for T004 → T005.
- T005 → US1, US2 and US3 regression tests. Integrate US1 in T009 → T010 → T011 → T012 → T013.
- T005 supplies US2's shared lifecycle. Coordinate edits to the shared service and router after T010 and T012, then implement T017 → T018 → T018a → T019/T020. Seed Trash directly to validate US2 without the Undo UI.
- T005 supplies US3's staging operations. Run T021 before T022 and T023. Full US3 acceptance uses T017–T018 for cross-story restore and grant auditing.
- T024 precedes T026 → T027 → T028. T029 follows all stories and backup work. T030 verifies the T019 startup integration before release. Ship backup exclusion with the first release that creates Trash entries.

## Parallel Execution Examples

- US1 — T006, T007 and T008 cover separate test files and can proceed together.
- US2 — T014, T015 and T016 exercise API, scheduler and UI independently.
- US3 — T021 can proceed alongside US2 test writing, while Phase 6 backup regressions in T024 use separate fixtures and files. T022 and T023 share import modules and run sequentially.

## Implementation Strategy

Validate US1 first as the demonstrable MVP. Then validate the Trash management and import increments against seeded data. Release after US2, US3 and the backup, migration, audit and locale gates pass so recovery remains available after the Undo notification expires.
