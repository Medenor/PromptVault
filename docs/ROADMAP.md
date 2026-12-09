# PromptVault Roadmap

_Rebuilt 2026-12-09 from the current `main` (v1.19.0). Replaces the 2025, 2026-07 and 2026-11-13 reports, whose completed items are recorded in `docs/CHANGELOG.md` and in git history. Detailed to-do lists for the August 2026 plan live in `docs/archives/IMPROVEMENT_PLAN_2026-08.md`, and each item links to its GitHub issue._

## Shipped

| Area                                                                        | Delivered                                                                                                                 | Where                                              |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Input validation                                                            | Pydantic request models, field limits, tag rules                                                                          | `src/web/models/`                                  |
| Structured logging and audit                                                | No `print()` in `src/`, request IDs, audit events                                                                         | `src/services/logging_service.py`                  |
| Authentication and RBAC                                                     | Argon2id, ES256 tokens with rotation, lockout, session cap, roles                                                         | `docs/AUTHENTICATION_SECURITY.md`                  |
| Two-factor authentication                                                   | TOTP, recovery codes, admin-enforced policy                                                                               | `specs/009-totp-2fa/`                              |
| Database                                                                    | SQLAlchemy and Alembic, SQLite and PostgreSQL (psycopg v3)                                                                | `docs/SPECS/SPEC_DATABASE.md`                      |
| Legacy JSON services removed                                                | Retired in PR #63                                                                                                         | `docs/CHANGELOG.md`                                |
| XSS hardening                                                               | `innerHTML` elimination, lint enforcement                                                                                 | `docs/archives/IMPROVEMENT_PLAN_2026-08.md` item 1 |
| Rate limiting beyond auth                                                   | Per-user buckets on prompt, import, export and backup routes                                                              | `docs/RATE_LIMITING.md`                            |
| Prompt sharing                                                              | Read and edit grants, shared-with-me filter                                                                               | `specs/007-prompt-sharing/`                        |
| Full-text search                                                            | FTS5 on SQLite, tsvector on PostgreSQL; opt-in Partial Search (#142)                                                      | `specs/008-full-text-search/`                      |
| Skill packages                                                              | Multi-file skills next to prompts, browsed and downloaded (#41)                                                           | `specs/011-skill-packages/`                        |
| App shell and navigation                                                    | One shell on every signed-in page, real links, Favorites, Shared and Skills as pages (#150)                               | `specs/012-app-shell-navigation/`                  |
| Trash with undo                                                             | Prompts and skills move to Trash, purged after 30 days (#145)                                                             | `specs/013-prompt-skill-trash/`                    |
| Library reading pane                                                        | List with a reading pane, a URL per prompt, keyboard browsing (#151)                                                      | `specs/014-library-reading-pane/`                  |
| Keyboard shortcuts and save wording                                         | `/` and Ctrl/Cmd + K to search, shortcuts that avoid browser clashes (#144), "Save changes" without git vocabulary (#156) | `docs/CHANGELOG.md`                                |
| Themes                                                                      | System, Light and Dark, saved per account (#55)                                                                           | `docs/CHANGELOG.md`                                |
| Release targets                                                             | `make release-dry-run` and `make release` (#52)                                                                           | `Makefile`                                         |
| God-file decomposition                                                      | Frontend and backend splits                                                                                               | `docs/archives/IMPROVEMENT_PLAN_2026-08.md` item 6 |
| Documentation portal                                                        | Docusaurus, EN/FR/DE/ES, served from Docker                                                                               | `docs-portal/`                                     |
| Tag and category management, bulk delete, mobile layout, accessibility pass | Shipped in the 2025 cycle (issues #16, #24, #25, #21)                                                                     | `docs/CHANGELOG.md`                                |

## Now

These are planned for the current cycle. The first group fixes bugs that are already specified and ready for an agent.

- **Trust and build fixes**
  - [#220](https://github.com/Medenor/PromptVault/issues/220) — Firefox crash in the nightly reading-pane accessibility test.
  - [#182](https://github.com/Medenor/PromptVault/issues/182) — axe violations on the Manage categories and Manage tags pages.
  - [#209](https://github.com/Medenor/PromptVault/issues/209) — version history fails after the access token expires.
  - [#217](https://github.com/Medenor/PromptVault/issues/217) — browser Back under open dialogs, and two reading-pane gaps.
  - [#216](https://github.com/Medenor/PromptVault/issues/216) — the signed-in library page loads every prompt and renders none.
- **AI-native prompt tooling** — live token estimate, per-prompt target model and parameters, optional Test Run panel with a user-supplied key. [#53](https://github.com/Medenor/PromptVault/issues/53).
- **Pagination completion** — bounded defaults on every list endpoint, "Load more" on the prompt grid. [#54](https://github.com/Medenor/PromptVault/issues/54).

## Next

Start once the "Now" items are in review.

- **Restore audit entry** — a full restore loses its own audit row (`FOREIGN KEY constraint failed`). Reproduce on `main` first. [#197](https://github.com/Medenor/PromptVault/issues/197).
- **Reading pane follow-ups** — Edit on its own route, a History tab with a dated timeline, a Sharing tab, and skills opening in the pane. [#152](https://github.com/Medenor/PromptVault/issues/152), [#153](https://github.com/Medenor/PromptVault/issues/153), [#154](https://github.com/Medenor/PromptVault/issues/154), [#155](https://github.com/Medenor/PromptVault/issues/155).
- **Library selection and sorting** — checkboxes only after "Select", a neutral bulk bar, sorting, and batch export of the selection. [#158](https://github.com/Medenor/PromptVault/issues/158).
- **One place for tags and categories** — an Organize page with rename, recolour and merge, with undo. [#159](https://github.com/Medenor/PromptVault/issues/159).
- **Prompt analytics dashboard** — owner-scoped usage stats built on the audit log and a `copy` event. [#56](https://github.com/Medenor/PromptVault/issues/56). The operational metrics slice is tracked in [#222](https://github.com/Medenor/PromptVault/issues/222).
- **Raw / rendered toggle** — show prompts as rendered Markdown, defaulting to raw. [#57](https://github.com/Medenor/PromptVault/issues/57).
- **Password-reset email** — the reset link is only logged today. Needs a decision on SMTP scope first. [#39](https://github.com/Medenor/PromptVault/issues/39).
- **Admin 2FA reset** — let an admin disable 2FA for a locked-out user. [#50](https://github.com/Medenor/PromptVault/issues/50).
- **Design consistency pass** — one primary action per view and the documented accent roles, after the structural work above. [#157](https://github.com/Medenor/PromptVault/issues/157).

## Later

- **Team collaboration, narrowed** — reject saves on a stale version, and refresh the list periodically. Live updates, presence and edit locks are out of scope. [#18](https://github.com/Medenor/PromptVault/issues/18).
- **Export, narrowed** — print-friendly HTML export (PDF through the browser). Third-party integrations are out of scope. [#24](https://github.com/Medenor/PromptVault/issues/24).
- **API, narrowed** — OpenAPI tags and examples, API keys for automation, `/api/v1` only when a breaking change needs it. SDKs and GraphQL are out of scope. [#20](https://github.com/Medenor/PromptVault/issues/20).
- **HTTPS and TLS support** — [#28](https://github.com/Medenor/PromptVault/issues/28).
- **Update from the admin UI** — host-side updater with backup, verification and rollback. Needs decisions on the host service and supported platforms. [#214](https://github.com/Medenor/PromptVault/issues/214).
- **MCP server** — expose prompts and skills to AI assistants. An idea that needs refinement first. [#215](https://github.com/Medenor/PromptVault/issues/215).
- **Remove the OpenTelemetry cap** — waiting on a `fastapi` release that supports `opentelemetry-api` 1.46. [#183](https://github.com/Medenor/PromptVault/issues/183).

## Out of scope

These requests were reviewed and declined. Each reason is recorded in `.out-of-scope/`:

- Live collaboration over WebSockets, presence and edit locks (`websocket-realtime-collaboration.md`).
- Third-party integrations, social previews, Anki, OPML and QR codes (`third-party-export-integrations.md`).
- Client SDKs, GraphQL, an API gateway and a developer portal (`api-sdks-graphql-and-gateway.md`).
- Product analytics, session recording, funnels and surveys (`product-analytics-and-session-recording.md`).

## Principles for ordering

- Close security and integrity gaps before adding features that widen the attack surface.
- Prefer additive changes that reuse existing repositories and the dual-backend migration pattern.
- Keep every item behind a GitHub issue so progress can be tracked in one place.

## Relationship to other documents

- `docs/archives/IMPROVEMENT_PLAN_2026-08.md` holds the detailed to-do lists and per-item status for the August 2026 plan.
- `docs/CHANGELOG.md` records what shipped in each release.
- `.out-of-scope/` records requests that were declined, and the reasons.
- This roadmap is the single prioritized view. When an item moves, update this file and the linked issue together.
