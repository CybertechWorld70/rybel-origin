# Stage 5 Evidence Index

All evidence in this package is dated 2026-12-05 UTC and records exactly what was available in the local workspace. No evidence file contains credentials.

| File | Contents | Boundary |
|---|---|---|
| `preflight-snapshot.txt` | Current runtime-configuration presence checks, migration-directory presence, and explicit non-execution record. | Local environment only; no hosted identity was queried. |
| `migration-integrity.txt` | `sha256sum -c` results, current file hashes, and byte comparisons for each canonical/tracked migration pair. | Local files only; checksums do not prove remote execution. |
| `migration-manifest.csv` | Nine-row migration/operator artifact inventory with computed hashes, dependencies, placement, and execution status. | No row is represented as executed on a Stage 5 database. |
| `regression-tests.txt` | Unedited verbose stdout from the fresh 40-test run. | Local Vitest/PGlite/synthetic personas only. |

Related earlier evidence, not reclassified as Stage 5: `docs/stage-4/evidence/` contains the 2026-11-19 disposable PostgreSQL 17.11 harness, 12 local concurrency races, and the 40-test prior run. See `docs/stage-4/03_test_and_validation_report.md` for its scope and limitations.

## Reproduction

From project root, rerun the local suite with:

```bash
NO_COLOR=1 bunx vitest run --reporter=verbose
```

Recompute current migration hashes with:

```bash
(cd supabase/staging/tracked && sha256sum -c SHA256SUMS)
sha256sum supabase/staging/Rybel_Origin_Migration_0001_Foundation_Access_Control.sql \
  supabase/staging/Rybel_Origin_Migration_0002_Platform_Access_Control.sql \
  supabase/staging/Rybel_Origin_Migration_0003_Security_Hardening.sql
```

Do not point Stage 4's disposable harness or any command at a hosted database. A real Stage 5 run requires separate environment identification and approval first.