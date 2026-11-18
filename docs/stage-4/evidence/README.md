# Stage 4 evidence index

- `run_sandbox_review.sh`: repeatable disposable PostgreSQL 17 setup and all probes; never runs operator script files.
- `concurrency_session.sql`: parameterized SQL executed independently in two concurrent psql sessions per race.
- `sandbox_results.txt`: actual full harness output from 2026-11-17.
- `concurrency_results.txt`: actual summaries for 12 demotion/suspension/revocation/deletion races.
- `sessions/`: 24 raw session logs with distinct backend PIDs, initial snapshots, errors, SQLSTATEs, and retry hints.
- `vitest_results.txt`: actual 40-test full-suite output from 2026-11-17.
- `vitest_verbose_results.txt`: actual named 40-test full-suite output rerun on 2026-11-18.
- `migration_checksums.txt`: canonical, preserved draft/operator, and timestamped-copy SHA-256 values.

The disposable cluster listens only on a Unix socket under `/tmp`, is stopped by the harness on exit, and is never connected to a live project.
