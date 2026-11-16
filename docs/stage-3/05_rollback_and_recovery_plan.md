# 5. Rollback & Recovery Plan

## If Migration 0002 (or 0003) fails part-way
Each file is wrapped in one transaction. Any error rolls back **everything in that file**; 0001 remains intact. Recovery: read the error, fix in a reviewed revision, re-run. Only risk: running the file statement-by-statement in a SQL editor without `begin`, which can leave partial objects — never do this.

## If bootstrap fails
The script is a single transaction with `ON_ERROR_STOP`. A failure leaves no profile change, no membership and no audit row. Typical causes: user id not in `auth.users`; platform already bootstrapped (with 0003). Fix input and re-run; replay of a successful bootstrap is a no-op with 0003.

## Restoring the previous application state
The app currently uses synthetic demonstration data and does not depend on the database. Disconnecting the backend (remove the environment values) returns the app to Stage 2 behaviour with no data loss.

## Reversibility
| Change | Reversible? | How / consequence |
|---|---|---|
| 0003 grants/revokes | Yes | Re-grant; **reopens security holes** — do not. |
| 0003 replaced functions | Yes | Re-run 0002's function bodies; reintroduces S3-03..06. |
| 0002 platform tables | Only before real use | `drop table … ` destroys memberships **and audit history**; audit trail loss is irreversible and must be approved in writing. |
| 0002 tenant RLS policies | Yes | Dropping policies makes tenant tables unreadable (RLS stays on) — safe-failing. |
| 0001 schema | Only while empty | Dropping loses all tenant data. Prefer restore from the step-3 backup. |
| Audit rows | **No** | Append-only by design; never delete. |
| Revoked memberships | **No** (terminal) | Issue a new invitation instead. |

Preferred full rollback: restore the step-3 backup / point-in-time marker rather than hand-written DROP statements.

## Post-recovery integrity checks
- Active super_admin count ≥ 1.
- `select count(*) from users u where is_platform_admin <> exists(select 1 from platform_memberships m where m.user_id=u.id and m.status='active')` = 0.
- System role permission sets equal the seed (test "seeds exactly the approved system-role permission sets").
- Audit row count is ≥ the pre-incident count (never lower).
- Every `revoked` row has `revoked_at` and `revoked_by`.

## Evidence (test coverage)
Vitest re-run 2026-11-14: **24/24 passed** — 11 access-logic, 1 currency, 1 routing, 11 migration (in-memory PostgreSQL). Gaps the suite does not cover, now covered by the sandbox harness: hosting default privileges (P1, P6, P7), support→super escalation (P2, P3), helper enumeration (P4), real two-session concurrency (P8; the vitest "row lock" test is single-session and only checks the lock statement exists), bootstrap replay/concurrency (P9, P10). Still uncovered: cross-tenant reads with real RLS sessions, membership suspension effects on tenant tables, and the operator script files themselves (not executed per Stage 3 rules). The two Stage 2 admin browser checks have no saved evidence.
