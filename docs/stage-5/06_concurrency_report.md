# Stage 5.6 — Super-Administrator Lifecycle and Concurrency Report

**Stage 5 status: BLOCKED.** No development-database sessions were opened; there are no Stage 5 session identifiers, transaction timestamps, SQLSTATEs, or final hosted super-admin counts. This report does not count earlier local races as Stage 5 successes.

## Retained Stage 4 disposable results (reference only)

The Stage 4 PostgreSQL 17.11 harness recorded 12 genuine two-session races using separate local connections, initially two active synthetic super administrators, and distinct backend PIDs. For each operation, both sessions targeted different active super administrators. These are not real Supabase results.

| Operation | Isolation | Stage 4 local result | Super admins remaining | Stage 5 result |
|---|---|---|---:|---|
| Demotion | READ COMMITTED | One operation succeeded; competing final-super change was rejected. | 1 | NOT RUN |
| Demotion | REPEATABLE READ | Both requests rejected before mutation with SQLSTATE `55000`. | 2 | NOT RUN |
| Demotion | SERIALIZABLE | Both requests rejected before mutation with SQLSTATE `55000`. | 2 | NOT RUN |
| Suspension | READ COMMITTED | One operation succeeded; competing final-super change was rejected. | 1 | NOT RUN |
| Suspension | REPEATABLE READ | Both requests rejected before mutation with SQLSTATE `55000`. | 2 | NOT RUN |
| Suspension | SERIALIZABLE | Both requests rejected before mutation with SQLSTATE `55000`. | 2 | NOT RUN |
| Revocation | READ COMMITTED | One operation succeeded; competing final-super change was rejected. | 1 | NOT RUN |
| Revocation | REPEATABLE READ | Both requests rejected before mutation with SQLSTATE `55000`. | 2 | NOT RUN |
| Revocation | SERIALIZABLE | Both requests rejected before mutation with SQLSTATE `55000`. | 2 | NOT RUN |
| Deletion (service-only) | READ COMMITTED | One operation succeeded; competing final-super change was rejected. | 1 | NOT RUN |
| Deletion (service-only) | REPEATABLE READ | Both requests rejected before mutation with SQLSTATE `55000`. | 2 | NOT RUN |
| Deletion (service-only) | SERIALIZABLE | Both requests rejected before mutation with SQLSTATE `55000`. | 2 | NOT RUN |

The Stage 4 reports describe the supported mechanism as a serialized lock on the `super_admin` role row followed by a fresh READ COMMITTED state check. Unsupported isolation is deliberately rejected with `55000`; the documented safe response is rollback of the entire transaction, begin a new READ COMMITTED transaction, re-read authorization/membership state, and retry only if the operation remains valid. No whole-transaction retry was executed for Stage 5 because there was no target.

## Required Stage 5 evidence

When a target is approved, run the four lifecycle pairs using two independent connections and record session/backend identifiers, isolation, transaction begin/end, operation order/overlap, SQLSTATE, result, and final active-super-admin count. Test the supported isolation and verify unsupported isolation rejects before mutation. Do not accept rejection under unsupported isolation as a passing lifecycle test. Do not retry only a failed statement or bypass a last-super-admin conflict.