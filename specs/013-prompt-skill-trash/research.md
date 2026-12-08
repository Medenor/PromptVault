<!-- SPDX-License-Identifier: MPL-2.0 -->

# Research — Trash Lifecycle and Integrations

## Lifecycle and visibility

**Decision.** Store Trash state on the existing prompt row. Share lifecycle logic across prompt and skill paths. Use an active predicate in repositories for user-facing reads and require explicit Trash queries for recovery and purge.

**Rationale.** `skill_package.py` and `skill_repository.py` attach skill data to the prompt ID. Keeping that ID preserves the relationships without rebuilding history. Apply the predicate before counts and pagination, including both FTS providers, substring fallback, shared access, versions, file downloads, exports and caches. Several modules query `Prompt` directly and need the same predicate: `sharing_repository.py` (Shared with me), `version_repository.py`, `tag_repository.py` (`list_all_with_counts`, orphan views), `category_repository.py` (`count_usage`, `delete_if_unused`), `tag_suggestion_service.py`, and the tag co-occurrence query that `tags_router.py` runs directly (moved into `TagRepository` to respect Principle I). Invalidate affected caches after successful writes.

**Taxonomy changes during Trash.** Category and tag deletes and merges (`clear_from_prompts`, `bulk_clear_from_prompts`, `merge_categories`, `clear_associations`, `merge_tags`) keep acting on every prompt row, trashed ones included. Restore therefore returns the taxonomy that still exists at restore time, and a merge re-points trashed items to the target. Usage checks count only active prompts, so a trashed item never blocks a category or tag delete. The alternative, skipping trashed rows during deletes, would leave dangling references or block deletes on invisible items.

**Alternatives considered.** A separate archive table would duplicate dependencies or require copying them on each transition. Filtering final results would leak counts and create incomplete pages.

## Undo and concurrent transitions

**Decision.** Use explicit operation IDs and an atomic restore against the original item set. Store Trash operations in a dedicated `trash_operations` table with a nullable actor user ID and a nullable session-binding digest, instead of `undo_operations`. `undo_operations.user_id` is a non-null foreign key to `users`, `UndoService.push` skips `user_id=None`, and admin-bypass bulk delete runs with no actor in anonymous mode, so the existing store cannot hold anonymous operations. Keep `undo_service.py` and its tag and category push/pop semantics unchanged. Support anonymous mutations with Undo bound to a server-issued, opaque browser-session cookie, issued and read by a dedicated dependency in `src/web/dependencies/trash_session.py`. Use HttpOnly and SameSite protection, use Secure on HTTPS, and keep only a digest of the binding in the Undo operation. Do not treat the operation ID as authentication.

**Rationale.** A last-operation pop can restore the wrong batch after another action. A token must also distinguish repeated deletions of the same stable item. Keep persisted Undo data limited to references and a caller binding. Check permissions again when restoring. Use guarded state changes and affected-row checks within a transaction. Test restore versus purge, repeated Undo, newer deletions and partial batches.

**Anonymous-mode access.** With `AUTH_ENABLED=false`, the only safeguard is network exposure (`src/web/dependencies/bypass.py`, Principle III). Every `/api/trash` route uses `get_user_or_bypass`, and the service treats a bypass caller as administrator-equivalent. That covers items trashed by admin-bypass bulk delete, whose owners do not match the system user. Undo alone stays bound to the browser session.

**Alternatives considered.** Reusing the unmodified type-based stack would bind a click to whichever operation is newest and currently skips anonymous operations. Making `undo_operations.user_id` nullable would change an existing table shared with tag and category Undo. Mapping anonymous callers to the system user would let any anonymous session redeem another's Undo.

## Import, scheduling and audit

**Decision.** Retain the Replace transaction and its replacement lock in `prompt_import_export_service.py`. Stage Trash marks only for active prompts in the set that Replace already targets and keep pre-Replace backup behaviour. Use active-title matching for Merge. Register a daily purge job using the existing scheduler lifecycle, including supported anonymous mode, and make its cutoff injectable in tests.

**Rationale.** Replace already stages clears and inserts in one session and currently emits `prompt.shares.destroyed_by_replace_import`. Replace the clear audit with Trash events and move share-destruction logging to the two actual destruction paths. Capture grant counts before deletion. Write lifecycle and grant-destruction records in the item transaction, use stable unique event IDs, and resume pending publication after interruption. The database record is the authoritative audit entry. Existing audit sinks receive the event ID for deduplication. Use current event naming conventions with an action that identifies manual deletion or purge. Daily polling yields a nominal delay of up to one day after eligibility while the scheduler is healthy. Each run fixes its cutoff at startup and drains eligible entries in bounded, stably ordered batches. Purge deletes each item through the ORM (`PromptRepository.delete` or `session.delete`), never a Core `DELETE`. `src/db/models/prompt.py` relies on ORM cascades because SQLite's `foreign_keys` PRAGMA is set only on the app engine, so a Core delete on the scheduler connection would orphan versions, branches, shares, skill files and skill packages. It rechecks the operation ID and cutoff at deletion so overlapping runs cannot delete a restored or re-trashed item or record a second purge. A failed batch leaves the run failed and eligible work visible to the next run.

**Alternatives considered.** A separate transaction for moving displaced prompts would leave library state inconsistent after failed imports. Request-driven cleanup would make retention depend on traffic.

## Backup exclusion

**Decision.** Keep the existing SQLite database and PostgreSQL plain-SQL restore formats. Enforce active-only filtering in the common backup creation path before metadata, encryption or upload.

- SQLite copies to a private scratch database, deletes the Trash graph there with foreign-key enforcement, removes `trash_operations` rows for excluded items, rebuilds FTS and compacts to the final artifact. Validate that search remains usable and a unique trashed search term and content are absent.
- PostgreSQL uses one exported repeatable-read snapshot. Keep native schema, unrelated table data, and sequence state. Omit native table data for the prompt graph and `trash_operations`, and export the permitted rows in native COPY format using the same snapshot. Assemble filtered data in the dump's data section before post-data constraints and triggers. Check generated columns and validate preview and restore with real PostgreSQL, including binary skill files and multiline text. [PostgreSQL pg_dump documentation](https://www.postgresql.org/docs/current/app-pgdump.html)
- Count included prompts from the same snapshot. Clean temporary data on failure, and publish backup metadata only after a valid artifact exists. Test manual, scheduled and pre-operation entry points. Document that previously generated archives and external database snapshots follow their own contents and retention.

**Rationale.** The current dump strategies snapshot the whole database and the backup count comes from a separate live query. Filtering a finished archive only during restore would leave discarded content in the archive. Keep the affected-table coverage tied to the schema and test all dependent records, including prompt branches and skill files.

**Alternatives considered.** PostgreSQL staging on the source server would require new database privileges and infrastructure assumptions. Switching backup formats would expand restore and preview changes.

## Migration and compatibility

**Decision.** Use nullable timestamp and operation fields so existing rows start active. Store `trashed_at` as UTC on both engines. SQLite returns `DateTime(timezone=True)` values as naive, so the repository attaches UTC to naive values on read, and purge eligibility is evaluated in SQL against a UTC cutoff rather than by subtracting datetimes in Python. Add portable indexes through Alembic. Follow issue #145's constraint on dialect-independent introspection and use `sa.true()` and `sa.false()` for boolean expressions where needed. Prompt titles and skill names have no uniqueness constraint, so restore needs no name-conflict rule.

**Rationale.** No destructive backfill is required. Validate upgrades with existing history and shares on both supported backends. Verify how pre-feature backup restores reach the current schema before active queries run.

**Alternatives considered.** A separate deletion flag would introduce two fields that can disagree about whether an item is in Trash.
