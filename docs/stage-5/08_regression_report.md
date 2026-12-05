# Stage 5.8 — Regression Test Report

**Actual run:** 2026-12-05 10:48:56 UTC  
**Runner:** Vitest 4.1.11 through Bun; project command `NO_COLOR=1 bunx vitest run --reporter=verbose`.  
**Result:** **40 tests passed, 0 failed, 4/4 test files passed.** Duration: 6.74 seconds. No skips or warnings were printed.  
**Raw output:** [`evidence/regression-tests.txt`](evidence/regression-tests.txt).

## Test-count comparison

Stage 4 baseline: 40 tests. Stage 5 run: 40 tests. No tests were added, removed, or modified for this report. This suite is a local regression result, not a hosted integration result.

| Suite | Count | Actual outcome |
|---|---:|---|
| Application access and currency (`src/test/rybel-access.test.ts`) | 12 | 12 passed |
| Routing (`src/test/app-routing.test.tsx`) | 1 | 1 passed |
| Migration 0002 baseline (`src/test/migration-0002.test.ts`) | 11 | 11 passed |
| Migration 0003 hardening (`src/test/migration-0003.test.ts`) | 16 | 16 passed |
| **Total** | **40** | **40 passed** |

## Scope and limits

Migration integration tests use PGlite with a synthetic Auth schema/claims and synthetic database roles. They do not contact Supabase. The app access tests use synthetic personas. The test count alone does not satisfy the Stage 5 requirements for real Auth, hosted grants/RLS catalog inspection, direct API authorization, clean hosted migration replay, or real-database concurrency.

The complete current test names and timings are preserved unedited in the raw output file. Prior Stage 4 reports contain a categorized test-name inventory and detailed local probe descriptions.