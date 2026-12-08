<!-- SPDX-License-Identifier: MPL-2.0 -->

# Data Model — Trash

| Entity | Data and invariants |
| --- | --- |
| Prompt | Existing stable ID, owner, type and relationships. Add nullable UTC `trashed_at` and an opaque deletion operation ID. Both are present in Trash and cleared on restore. Existing rows start active. `trashed_at` is written and compared as UTC on both engines. Naive values read back from SQLite are treated as UTC, and purge eligibility is filtered in SQL against the UTC cutoff. |
| Skill package | Uses the same prompt row and lifecycle. Package metadata and files remain attached and inherit visibility from the parent. Version counts reflect the history actually stored for the item. |
| Versions, tags, category, favourite and grants | Retained under the original ID. Ordinary reads and mutations resolve the active parent first. Permanent deletion and purge go through ORM deletes so the cascades in `src/db/models/prompt.py` remove owned records on both engines, while preserving shared taxonomy. Category and tag deletes and merges also update trashed rows, so restore returns the taxonomy that exists at restore time. Taxonomy counts and usage checks ignore trashed rows. |
| Trash operation (`trash_operations`) | New table. One row per successful single or bulk action: unique operation ID (the single "operation ID" used by the Undo action, the Trash list and permanent-delete confirmation; the prompt row's deletion operation ID references it), entity type, original target IDs, nullable `actor_user_id` (foreign key to `users`, null for anonymous or admin-bypass callers), nullable `session_binding_digest` (set in anonymous mode), created time and state. Kept separate from `undo_operations`, whose `user_id` is non-null. Bind targets to the operation ID so stale Undo cannot restore a later deletion. Keep the cookie secret out of the stored row and out of responses. |
| Audit record | Capture actor or scheduler identity, item ID and type, action, and applicable destroyed-grant count. Persist a unique event ID and publication state alongside the item change in the same transaction. Retain the database record as the authoritative history. Publish through existing audit conventions with the stable ID after commit. Make replay idempotent for audit consumers. Application backups include these records. A full restore replaces the database, so it returns them to their state at backup time and empties Trash; the restore confirmation says so. |

## Transitions

| Action | Preconditions | Result |
| --- | --- | --- |
| Trash | Every requested target is active and caller may delete it | Mark all targets in one transaction. |
| Restore | In Trash and caller owns the item, is an administrator, or is any anonymous-mode caller | Clear Trash fields and expose the same item under current access rules, with the category and tags that still exist. |
| Undo | Caller performed the operation (same `actor_user_id`, or matching session digest in anonymous mode) and every original target still belongs to it | Restore the whole original target set atomically. |
| Delete permanently | Item is in Trash, caller has Trash management rights, and the confirmed operation ID matches the current entry | Delete item and dependents through the ORM after explicit UI confirmation. |
| Purge | Still in the same Trash operation and `trashed_at` is at or before run start in UTC minus 30 days | Permanently remove eligible items through the ORM on the next successful run. |

Serialize conflicting transitions and recheck state in the write transaction. Test concurrent restores and removals, and begin a fresh deletion cycle on re-delete. Keep an index that supports purge by timestamp and stable item ID. Hold the cutoff fixed across all batches, use stable ordered traversal, and report a run as successful only after it has exhausted eligible entries. Restore has no name-conflict rule, because prompt titles and skill names are not unique.
