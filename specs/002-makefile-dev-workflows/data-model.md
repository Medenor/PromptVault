# Data Model: Developer Workflow Makefile

**Feature**: `002-makefile-dev-workflows` | **Date**: 2026-07-03

This feature introduces no persistent data (no database, no schema, no files
emitted at rest — see `plan.md` "Storage: N/A"). Its "model" is the **Make
target graph**: the variables, targets, prerequisites, and recipes that form
the developer-facing surface area. This document enumerates them so
`contracts/make-targets.md` can reference them without duplication.

---

## Variables (recipe-time constants)

| Variable            | Value                               | Purpose                                                                   |
| ------------------- | ----------------------------------- | ------------------------------------------------------------------------- |
| `PYTHON`            | `.venv/bin/python`                  | Pinned project interpreter (created on `install`).                        |
| `PIP`               | `.venv/bin/pip`                     | Installer for the project interpreter.                                    |
| `BACKEND_PORT`      | `7870` (`?=`, overridable)          | Backend dev port. Passed to `run_web.py` as `PORT`; also the Vite proxy target (`vite.config.ts` reads `BACKEND_PORT`). |
| `FRONTEND_PORT`     | `7873` (`?=`, overridable)          | Vite dev-server port; `vite.config.ts` reads `FRONTEND_PORT`.             |
| `PG_TEST_FILES`     | list of test files                  | Test files with a PostgreSQL leg, run one by one by `test-postgres`.      |
| `PYTEST`            | `python3 -m pytest`                 | Canonical, AGENTS-mandated test runner (never bare `pytest`).             |
| `BACKEND_TEST_CMD`  | `$(PYTEST)`                         | Backend test command; `--cov-fail-under=85` comes from `pytest.ini`.      |
| `FRONTEND_TEST_CMD` | `npm run test:unit:coverage`        | Frontend test + coverage command; thresholds from `vitest.config.ts`.     |
| `COMPOSE`           | `docker compose`                    | Docker Compose v2 plugin invocation.                                      |
| `VENV_DIR`          | `.venv`                             | Standardized virtualenv directory name.                                   |

**Validation rule**: `PYTHON`/`PIP` must resolve to a Python 3.14+ interpreter
(constitution §"Python runtime: 3.14+ minimum"). `install` creates it; other
Python targets fail fast with a human-readable message if `.venv` is absent.

---

## Targets (the public CLI surface)

Legend: **Phony** = always-run (no file artifact). **Prereqs** = dependencies.

### Core aggregate targets

| Target    | Phony | Prereqs                            | Recipe intent                                                          |
| --------- | ----- | ---------------------------------- | ---------------------------------------------------------------------- |
| `help`    | yes   | —                                  | Default goal. Prints every target + one-line description.              |
| `install` | yes   | `install-backend install-frontend` | Installs all deps in order: backend first, then frontend.              |
| `dev`     | yes   | `check-deps`                       | Starts backend + frontend concurrently; `trap` cleans up on interrupt. |
| `test`    | yes   | `test-backend test-frontend`       | Runs both suites + coverage; fails if either fails.                    |
| `lint`    | yes   | `lint-backend lint-frontend check-file-sizes` | Format-check + lint + typecheck across both stacks, then the non-blocking file-size warning. |
| `build`   | yes   | `build-frontend build-image`       | Produces compiled frontend assets + production image.                  |

### Granular (single-stack) variants — required by FR-009

| Target             | Stack    | Recipe (canonical command)                                                    |
| ------------------ | -------- | ----------------------------------------------------------------------------- |
| `install-backend`  | backend  | Create `.venv` if missing (or recreate it when it holds Python < 3.14) → `pip install -e ".[test,dev,setup]"`. |
| `install-frontend` | frontend | `npm ci`.                                                                     |
| `test-backend`     | backend  | `$(BACKEND_TEST_CMD)` (enforces 85% via `pytest.ini`).                        |
| `test-frontend`    | frontend | `$(FRONTEND_TEST_CMD)` (enforces `vitest.config.ts` thresholds).              |
| `lint-backend`     | backend  | `black --check src tests` + `ruff check src tests` + `mypy src` + `$(PYTEST) --collect-only --no-cov -q` + a no-`print(` check on `src` and `run_web.py`. |
| `lint-frontend`    | frontend | `npm run lint` + `npm run typecheck` + `npm run format:check`.                |
| `build-frontend`   | frontend | `npm run build` → `dist/static/`.                                             |
| `build-image`      | infra    | `$(COMPOSE) build web`.                                                       |

### Auto-fix variant — FR (US3, scenario 3)

| Target     | Phony | Recipe                                                                |
| ---------- | ----- | --------------------------------------------------------------------- |
| `lint-fix` | yes   | `black src tests` + `ruff check --fix src tests` (in place) + `npm run lint:fix` + `npm run format`. |

### Targets added after the original design

| Target                                                                                    | Notes                                                                                           |
| ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `e2e`                                                                                     | Prereq `check-deps`; runs `scripts/run_e2e.py` (disposable app on port 18770).                  |
| `test-postgres`                                                                           | Needs `DATABASE_URL`; resets the schema before each file in `PG_TEST_FILES`.                    |
| `check-file-sizes`                                                                        | Non-blocking; part of `lint`.                                                                   |
| `release-prepare`, `release-prepare-dry-run`, `release`, `release-dry-run`                | Version bump and publish scripts in `scripts/release_*.py`. `VERSION=X.Y.Z` for the first two.  |
| `docs`                                                                                    | docs-portal dev server.                                                                         |

### Prerequisite / safety guard targets

| Target          | Phony | Behavior                                                                                                                                |
| --------------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `check-deps`    | yes   | Verifies `.venv` and `node_modules` exist; else instructs to run `make install`. Run by `dev` and `e2e` only.                           |
| `check-runtime` | yes   | Verifies `python3` (≥3.14) and that `node` exists (no Node version check); fail-fast message otherwise. No target depends on it.       |

> **Note on `check-deps`**: it is invoked _inside_ the recipe of `dev` (not as a
> make prerequisite; `e2e` does list it as a prerequisite) so its failure message is printed in context. Targets like
> `test`/`lint`/`build` reference the corresponding already-installed toolchain;
> the canonical commands themselves already fail loudly on missing deps, so the
> explicit guard is light-touch (presence checks only).

---

## State transitions

The only meaningful state machine is the venv/node_modules provisioning:

```
[bare clone]
   │ make install
   ▼
[.venv created (Py3.14+) ─ deps installed ─ node_modules present]
   │ make dev | test | lint | build
   ▼
[dev environment running] / [artifacts produced]
```

- **Re-entrant**: `make install` is idempotent (venv created only if missing;
  `pip install -e .` and `npm ci` are safe to re-run).
- **No destructive transitions**: no target deletes state (additive-only,
  FR-011). Cleanup of orphaned _processes_ (not files) occurs in the `dev`
  trap handler.

---

## Relationships

```
help  ◄── default goal (.DEFAULT_GOAL)
install ─┬─ install-backend
         └─ install-frontend
dev ─────── check-deps (in-recipe guard)
test ─┬─ test-backend
      └─ test-frontend
lint ─┬─ lint-backend
      ├─ lint-frontend
      └─ check-file-sizes
build ┬─ build-frontend
      └─ build-image
lint-fix (standalone)
```

All aggregate targets are `PHONY` (declared in `.PHONY:`), so they always run
and never collide with any real file in the repository.
