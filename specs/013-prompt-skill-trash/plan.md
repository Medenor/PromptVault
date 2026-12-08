<!-- SPDX-License-Identifier: MPL-2.0 -->

# Implementation Plan — Trash for Prompts and Skills with Undo

**Branch** `Medenor/feat-trash-for-prompts-and-skills-with-undo` · **Date** 2026-12-08 · [Feature specification](spec.md)

## Summary

Extend the shared prompt and skill lifecycle with reversible deletion. Route normal reads through active-item queries, keep recovery and permanent removal in a dedicated Trash surface, and apply the same lifecycle to Replace import. Create application backups from snapshots with Trash data removed.

## Technical Context

| Area | Project context |
| --- | --- |
| Language | Python 3.14+, TypeScript |
| Dependencies | Existing FastAPI, SQLAlchemy, Alembic and APScheduler stack |
| Storage | SQLite and PostgreSQL, including their existing full-text search paths |
| Validation | Pytest, Vitest and browser smoke tests |
| Platform | Self-hosted PromptVault with optional authentication |
| Scope | Existing web app, database, scheduler, four locales and docs portal |
| Performance | Filter active results before counting, ranking or paging. Page Trash and process purge candidates in bounded batches. |

## Constitution Check

| Principle | Design gate |
| --- | --- |
| Layering | Handlers use lifecycle services, which call repositories with an explicit transaction boundary. Move the existing direct `Prompt` query in `tags_router.py` (tag co-occurrence) into `TagRepository` rather than filtering it in the router. |
| Coverage | Add regression tests before or alongside each slice. Keep backend and frontend coverage at or above 85%. |
| Authentication | Apply owner/admin checks in authenticated mode. In anonymous mode, keep the network-exposure guard of Principle III; every reachable caller has administrator-equivalent Trash rights. Test direct requests, grantees, cross-owner mutations and anonymous-mode Trash access. |
| Frontend | Keep new logic under `src/web/static/ts/` and use typed translation keys in all four locales. |
| Persistence | Use ORM queries and Alembic. Verify migrations and competing writes on both database engines. |
| Development | Use Makefile targets and isolated databases. Validate scheduler startup and graceful shutdown with a dedicated scratch Compose project, renamed `container_name` values, isolated ports, networks, database and volumes, as required by `docs/agents/git-and-docker-safety.md`. |
| Branch naming | Development Workflow 1 (constitution 1.1.0) allows the Orca-managed branch `Medenor/feat-trash-for-prompts-and-skills-with-undo` because `.specify/feature.json` points to `specs/013-prompt-skill-trash` and the spec header names the branch. |

The Phase 1 contracts preserve these boundaries. The design requires no new runtime dependency or constitution exception.

## Project Structure

| Area | Files and directories |
| --- | --- |
| Persistence | `alembic/versions/`, `src/db/models/` (including a new `trash_operation.py`), `src/db/repositories/` (prompt, sharing, version, tag and category repositories), `src/db/search/` |
| Taxonomy | `src/web/routers/tags_router.py`, `src/services/tag_suggestion_service.py` |
| Lifecycle, import and backups | `src/services/prompt_data_service_db.py`, `src/services/skills/`, `src/services/undo_service.py`, `src/services/prompt_import_export_service.py`, `src/services/backup_dump_strategy.py`, `src/services/backup_creation_service.py` |
| Scheduling | `src/scheduler/`, `src/web/startup.py` |
| HTTP and UI | `src/web/routers/`, `src/web/routing_setup.py`, `src/web/templates/`, `src/web/static/ts/` (including `app/bulk-actions.ts`, `utils/api.ts` and `types/api/responses.ts`), `src/web/static/locales/` |
| Validation and documentation | `tests/`, frontend tests under `src/web/static/ts/`, `docs-portal/` |

## Implementation Sequence

1. Add lifecycle fields, the `trash_operations` table and repository queries. Verify that upgrades preserve existing records and active read paths consistently hide Trash, including both full-text providers, sharing, version, tag and category queries, and direct skill file access.
2. Route single and bulk deletes and Undo through the lifecycle service. Add the Trash list and item actions. Verify transactional behaviour, authorisation and localisation.
3. Add scheduled purge that drains each run's fixed cutoff in bounded batches, deleting through the ORM so dependent rows cascade on both engines. Bind permanent-delete confirmation to the current Trash entry. Persist lifecycle and grant-destruction audit records in the same transaction as the item change, with recoverable publication. Retain the existing skill deletion audit contract and make it distinguish reversible and permanent events (T018a).
4. Stage Replace and Merge changes with the existing import flow and implement filtered backup snapshots. Cover rollback, restore and backup round trips.
5. Update the four docs portal locales and run the cross-engine validation guide.

## Design Artifacts

- [Research and decisions](research.md)
- [Data model](data-model.md)
- [HTTP and UI contracts](contracts/trash.md)
- [Validation quickstart](quickstart.md)
