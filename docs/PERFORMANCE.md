# Performance benchmark

`make benchmark` measures the core workflows of a disposable PromptVault instance filled
with a synthetic library. Use it to get a baseline before a performance change and to
compare the change against it.

The reference results are in
[benchmarks/1.22.0-baseline.md](benchmarks/1.22.0-baseline.md) (raw data:
[1.22.0-baseline.json](benchmarks/1.22.0-baseline.json)). They measure the application
code of `main` at `b1830a7`, the state before the 1.22.0 optimizations. That commit still
reports application version 1.21.0.

## Requirements

- The usual development setup (`make install`), Node.js and the Playwright Chromium build
  (`npx playwright install chromium`).
- Docker for PostgreSQL. `--engine sqlite` needs no Docker.
- macOS or Linux (the harness uses `ps` and `flock`).

## Commands

```bash
# Everything, both engines, the baseline profile
make benchmark

# Scenario names (a name prefix selects a group)
make benchmark BENCH_ARGS="--list"

# One workflow on one engine
make benchmark BENCH_ARGS="--engine sqlite --scenario api.search_broad --output benchmark-results/head.json"

# Smoke run in seconds (numbers are meaningless)
make benchmark BENCH_ARGS="--profile small --engine sqlite --quick --samples 3 --browser-samples 2"

# Compare two result files
make benchmark BENCH_ARGS="compare docs/benchmarks/1.22.0-baseline.json benchmark-results/head.json"
```

| Option                            | Default                      | Meaning                                                   |
| --------------------------------- | ---------------------------- | --------------------------------------------------------- |
| `--engine sqlite\|postgres\|both` | `both`                       | Database engines                                          |
| `--scenario PREFIX`               | all                          | Repeatable                                                |
| `--profile small\|baseline`       | `baseline`                   | Dataset size                                              |
| `--seed N`                        | `355`                        | Dataset seed                                              |
| `--samples N`                     | `40`                         | Timed requests per API scenario, after 5 warm-up requests |
| `--browser-samples N`             | `10`                         | Timed runs per browser cell                               |
| `--quick`                         | off                          | One operation per backup and import scenario              |
| `--merge-rows N`                  | `1000`                       | Rows in the Merge import file, half of them duplicates    |
| `--output PATH`                   | `benchmark-results/run.json` | JSON result; a Markdown report is written next to it      |
| `--app-root PATH`                 | this checkout                | Checkout whose server and frontend are measured           |
| `--no-build`                      | off                          | Reuse the existing `dist/` instead of `npm run build`     |

Invocations on one machine take turns through a lock file
(`/tmp/promptvault-benchmark.lock`) and print that they are waiting, so two runs never
measure at the same time. Other load on the machine still distorts results: stop test
suites and builds, and check the load averages recorded in the report. Each scenario
records the 1-minute load average before and after it; the Markdown shows the higher one as
`load1_max`. Rerun a scenario whose load is out of line with the others.

The `api.skill_instructions_*`, `api.skill_files_large` and `api.skill_md_long` scenarios
measure what the reading pane requests. A checkout without those endpoints skips them.

## Comparing a branch

Use the harness of one checkout against the code of another, so only the application
differs:

```bash
make benchmark BENCH_ARGS="--app-root ../my-branch-checkout --output benchmark-results/head.json"
make benchmark BENCH_ARGS="compare docs/benchmarks/1.22.0-baseline.json benchmark-results/head.json"
```

The other checkout needs `node_modules` for the frontend build. Its `.venv` is used for
the server when it has one. The dataset is inserted at the 1.22.0 schema revision and then
upgraded with that checkout's migrations, so new columns or tables are filled by their
backfill as on a real upgrade.

`compare` refuses files with a different schema version, profile or dataset digest. It
warns when the environment or sample counts differ. The committed baseline describes one
machine: on another, measure the baseline again from `b1830a7` with `--app-root` before
comparing.

## What runs

Every run uses a temporary directory with its own data directory and JWT keys, an
environment built from an allowlist (`.env` is never read), rate limiting off, and a port
bound before the server starts. PostgreSQL is a `postgres:15-alpine` container named
`promptvault-bench-<random>`, with data in tmpfs, a random local port and password, removed
at the end. The harness does not use Docker Compose. If a run is killed with `SIGKILL`,
remove the leftover container by its exact name.

### Dataset

`scripts/benchmark/dataset.py` generates everything from the seed; no real prompt content
is used. The same seed gives the same digest.

The `baseline` profile has 8 users, 20 categories, 60 tags and about 5,000 prompts owned by
`bench_user` (about 20%), an admin and six other users. Other users' prompts are private,
shared for reading, shared for editing, legacy public, or "revoked" (the grant to
`bench_user` is gone); some items are in Trash and some are favorites. Body lengths are
long-tailed (median about 1.2 KB, up to 20 KB). Three prompts have 400 versions of 6 KB
each. There are 20 small skills, one skill with 400 text files and one with a 400 KB
`SKILL.md`.

Rows are bulk inserted, not created through the API. Seeding takes seconds, and the seeded
SQLite file is cached in the system temporary directory for the rest of the day.

### API scenarios

One request at a time, as the admin and, where visibility matters, as an ordinary user.
For each: p50, p95 and maximum latency seen by the client, response size, and these
per-request values (medians):

- `queries`: statements sent through SQLAlchemy
- `sql_ms`: time in cursor execution (row fetching is not included)
- `orm`: ORM instances loaded
- `rows`: rows fetched from database cursors, including Core queries
- `peak_rss_mb`: highest resident memory of the server process tree, sampled every 100 ms

The application sends no compressed responses, so wire and decoded sizes are equal.

The counters come from `scripts/benchmark/launcher.py`, which wraps the unchanged
application in an ASGI middleware and SQLAlchemy listeners. They add a small cost to every
timing, the same for every run.

### Backup, import and comparison

An open-loop probe requests the admin's first library page every 250 ms. Latency counts
from the time each request was due, so a blocked server shows up as slow probes instead of
fewer probes. The report covers only probes that overlap an operation, next to an idle run.

- `backup`: manual backups, at least 5 and until 15 s of backup time
- `import_append`: three imports of 1,000 prompts (the row limit per file)
- `import_replace`: three Replace imports of 1,000 prompts, each on a fresh copy
- `import_merge`: three Merge imports of 1,000 prompts, each on a fresh copy. Every other
  row takes the title of a prompt already in the library, so 500 are skipped and 500
  added. Before #362 a merge reloaded the whole library for every row: measure such a
  checkout with `--merge-rows 10 --quick`. An operation that exceeds 900 s fails the run.

Each scenario starts from a fresh copy of the dataset. `peak_rss_mb` covers the operation
windows; `idle_rss_mb` is the median just before the first one.

- `compare`: comparisons of the first and last version of a long history, the slowest
  case, at least 5 and until 15 s of comparison time

The `version_compare_neighbour` API scenario measures the usual comparison, a version with
its parent.

### Browser

Playwright Chromium, desktop (1440×900) and mobile (Pixel 7, CPU 4x slower, 150 ms latency,
1,600 kbit/s down, 750 kbit/s up, set through the Chrome DevTools Protocol).

| Step              | Timed from                                              | Until                                                                                              |
| ----------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `library`         | navigation start                                        | the first list row exists                                                                          |
| `search`          | typing the broad term                                   | the search response has arrived and the list has its new rows (includes the 300 ms input debounce) |
| `filters_ready`   | tag filter click while page 2 of the library is pending | the list has the filtered query's rows                                                             |
| `history`         | click on the History tab                                | the first version entry exists                                                                     |
| `skill`           | click on the large skill's row                          | its instructions have text                                                                         |
| `skill_long`      | click on the long skill's row                           | its instructions have text                                                                         |
| `skill_copy`      | click on the large skill's row                          | the clipboard holds `SKILL.md`; Copy is clicked as soon as it can be                               |
| `skill_long_copy` | click on the long skill's row                           | as `skill_copy`                                                                                    |

"Cold" is a new browser context for every sample. "Repeat" reuses one context after an
unmeasured pass, so the HTTP cache is warm. DevTools network emulation does not reach
requests made by a service worker, so service workers are blocked in all cold runs and in
all mobile runs. Only desktop repeat runs use the service worker.

`bytes`, `requests` and `queries` are counted by the server from the start of the step
until the network is quiet. Bytes are response bodies, without headers.

## Limits

- One machine, a loopback network and one active user. The numbers compare versions; they
  do not predict a deployment.
- With 40 samples, p95 is the 38th value. With 10 browser samples, p95 is the maximum:
  treat it as indicative.
- Noise. The API scenarios were run twice in a row on the baseline machine (1-minute load
  between about 3.5 and 8). Absolute difference between the two runs, over 27 scenarios:

  | Engine     | p50 median / 9 in 10 / worst | p95 median / 9 in 10 / worst |
  | ---------- | ---------------------------- | ---------------------------- |
  | SQLite     | 3.5% / 12% / 35%             | 5.7% / 25% / 100%            |
  | PostgreSQL | 1.4% / 6% / 7%               | 3.7% / 15% / 21%             |

  The SQLite worst case is one scenario (`library_sort_created.user`, p95 34 then 68 ms).
  Treat a change below the "9 in 10" figure as noise, and run both sides again before
  trusting one outlier. The spread of the backup, import and browser scenarios was not
  measured.

- `version_compare` measures about 1 s on both engines because the character diff stops
  at the 1 s default timeout of `diff-match-patch`. The figure does not move until the diff
  finishes within the timeout, and a faster machine returns a finer diff, not a faster
  response.
- Server memory excludes PostgreSQL, which runs in its container.
- Without a host `pg_dump`, backups and the backup before Replace run `pg_dump` inside the
  benchmark container through `docker exec`. That adds process startup time to each of the
  two dump passes, and `pg_dump` memory is not in the server's figures.
  `pg_dump_shim_startup_ms` is one first invocation at setup: in the baseline it is longer
  than a whole later backup, so do not subtract it from the timings. Docker Desktop on
  macOS also adds network and filesystem overhead to PostgreSQL timings.
- SQLite files and PostgreSQL tmpfs are not production storage.
