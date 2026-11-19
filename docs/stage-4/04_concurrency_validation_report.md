# Stage 4 Concurrency Validation Report

**Validation run:** 2026-11-19, within the disposable PostgreSQL run recorded at 18:33:32–18:33:46 UTC  
**Result:** **12/12 genuine two-session races passed; 24/24 raw session logs retained**  
**Environment:** isolated PostgreSQL 17.11, synthetic `rybel_s4`, Unix socket only, no hosted/live database  
**Operator scripts:** not executed. Deletion races used direct synthetic service-operator SQL, not `decommission_platform_account.sql`.

## 1. Mechanism under test

Each race starts with two different active super administrators, synthetic users A and B. Both sessions independently attempt to remove their own target's active super-admin status through demotion, suspension, revocation, or service-only physical deletion.

`guard_platform_membership` calls `assert_super_admin_remains` for operations that can remove an active super admin. That path:

1. Calls `lock_super_admin_role`.
2. Requires `transaction_isolation = 'read committed'`; otherwise raises SQLSTATE `55000` before mutation.
3. Locks the single `platform_roles` row whose key is `super_admin` using `FOR UPDATE`.
4. Checks whether another active super admin would remain.
5. Holds the role-row lock until transaction end.

At READ COMMITTED, the second waiter sees the first transaction's committed membership state after lock release. Exactly one competing removal can therefore succeed. REPEATABLE READ/SERIALIZABLE cannot refresh an earlier snapshot after waiting, so those levels are refused explicitly rather than risking zero active super admins.

## 2. Common execution order and overlap

For every row below, the harness launched Session A and Session B as separate background `psql` processes. Each session:

1. Executed `BEGIN ISOLATION LEVEL …` at the row's isolation level.
2. Reported a distinct `pg_backend_pid()`; PIDs are included below.
3. Read `active_supers_before = 2`.
4. Executed `pg_sleep(0.75)` to create real overlap.
5. Ran its operation against its assigned target: Session A targeted user A; Session B targeted user B.
6. Attempted `COMMIT`. Failed operations were captured with verbose SQLSTATE and rolled back by the harness workflow.

There was no artificial sequence in which one entire session finished before the other started. “A first” or “B first” below identifies which overlapping session acquired the super-admin role-row lock and committed successfully.

### Operation definitions

- **Demote A/B:** `change_platform_membership_role(target, 'platform_support')`.
- **Suspend A/B:** `suspend_platform_membership(target)`.
- **Revoke A/B:** `revoke_platform_membership(target)`.
- **Delete A/B:** direct service-only `DELETE FROM platform_memberships WHERE user_id = target`.

## 3. All 12 races

“PostgreSQL serialization failure” means SQLSTATE `40001` or `40P01`; none occurred. SQLSTATE `55000` at stricter isolation is a deliberate prerequisite rejection, not a PostgreSQL serialization failure.

| Race | Operation / isolation | Session A operation and actual result | Session B operation and actual result | Execution order / overlap | Expected result | Actual active supers | Serialization failure / retry |
|---|---|---|---|---|---|---|---|
| RACE-01 | Demotion / READ COMMITTED | Demote A; **committed**, PID 7599 | Demote B; **P0001 final-super rejection**, PID 7598 | Concurrent; A acquired lock and committed first; B rechecked after waiting | Exactly one success; loser blocked; one remains | **1 — PASS** | No `40001`/`40P01`; no retry required or performed; P0001 must not be bypassed |
| RACE-02 | Demotion / REPEATABLE READ | Demote A; **55000**, PID 7633 | Demote B; **55000**, PID 7632 | Concurrent; both rejected at isolation check before mutation | Both rejected safely; two remain | **2 — PASS** | No serialization failure; whole-transaction rollback and retry at READ COMMITTED required if still valid |
| RACE-03 | Demotion / SERIALIZABLE | Demote A; **55000**, PID 7665 | Demote B; **55000**, PID 7666 | Concurrent; both rejected before mutation | Both rejected safely; two remain | **2 — PASS** | No serialization failure; whole-transaction retry at READ COMMITTED required if still valid |
| RACE-04 | Suspension / READ COMMITTED | Suspend A; **P0001 final-super rejection**, PID 7699 | Suspend B; **committed**, PID 7698 | Concurrent; B acquired lock and committed first; A rechecked after waiting | Exactly one success; loser blocked; one remains | **1 — PASS** | No `40001`/`40P01`; no retry required or performed; P0001 must not be bypassed |
| RACE-05 | Suspension / REPEATABLE READ | Suspend A; **55000**, PID 7730 | Suspend B; **55000**, PID 7731 | Concurrent; both rejected before mutation | Both rejected safely; two remain | **2 — PASS** | No serialization failure; whole-transaction retry at READ COMMITTED required if still valid |
| RACE-06 | Suspension / SERIALIZABLE | Suspend A; **55000**, PID 7765 | Suspend B; **55000**, PID 7764 | Concurrent; both rejected before mutation | Both rejected safely; two remain | **2 — PASS** | No serialization failure; whole-transaction retry at READ COMMITTED required if still valid |
| RACE-07 | Revocation / READ COMMITTED | Revoke A; **P0001 final-super rejection**, PID 7796 | Revoke B; **committed**, PID 7797 | Concurrent; B acquired lock and committed first; A rechecked after waiting | Exactly one success; loser blocked; one remains | **1 — PASS** | No `40001`/`40P01`; no retry required or performed; P0001 must not be bypassed |
| RACE-08 | Revocation / REPEATABLE READ | Revoke A; **55000**, PID 7829 | Revoke B; **55000**, PID 7830 | Concurrent; both rejected before mutation | Both rejected safely; two remain | **2 — PASS** | No serialization failure; whole-transaction retry at READ COMMITTED required if still valid |
| RACE-09 | Revocation / SERIALIZABLE | Revoke A; **55000**, PID 7861 | Revoke B; **55000**, PID 7862 | Concurrent; both rejected before mutation | Both rejected safely; two remain | **2 — PASS** | No serialization failure; whole-transaction retry at READ COMMITTED required if still valid |
| RACE-10 | Service-only deletion / READ COMMITTED | Delete A; **committed**, PID 7895 | Delete B; **P0001 final-super rejection**, PID 7896 | Concurrent; A acquired lock and committed first; B rechecked after waiting | Exactly one success; loser blocked; one remains | **1 — PASS** | No `40001`/`40P01`; no retry required or performed; P0001 must not be bypassed |
| RACE-11 | Service-only deletion / REPEATABLE READ | Delete A; **55000**, PID 7928 | Delete B; **55000**, PID 7929 | Concurrent; both rejected before mutation | Both rejected safely; two remain | **2 — PASS** | No serialization failure; whole-transaction retry at READ COMMITTED required if still valid |
| RACE-12 | Service-only deletion / SERIALIZABLE | Delete A; **55000**, PID 7961 | Delete B; **55000**, PID 7960 | Concurrent; both rejected before mutation | Both rejected safely; two remain | **2 — PASS** | No serialization failure; whole-transaction retry at READ COMMITTED required if still valid |

## 4. Exact errors and interpretation

### READ COMMITTED loser

```text
P0001: Operation would leave Rybel Origin without an active platform super administrator
```

This is the expected final-super-admin state conflict. It proves the second transaction did not remove the remaining active super admin. It is not a transient serialization error and must not be caught and ignored. Any later operation requires a fresh decision after re-reading current membership state.

### REPEATABLE READ / SERIALIZABLE rejection

```text
55000: Super-admin membership changes require READ COMMITTED isolation
HINT: Roll back and retry the entire transaction at READ COMMITTED; do not retry only the failed statement.
```

Both sessions were rejected before mutation and both initial active super admins remained. The harness did not automatically retry. A caller that still needs the operation must:

1. Roll back the whole failed transaction.
2. Begin a new READ COMMITTED transaction.
3. Re-read the membership and caller authorization state.
4. Retry only if the operation remains valid.

Retrying only the failed statement, or retrying at the same stricter isolation, is unsupported and unsafe.

## 5. Raw evidence map

All logs are under `docs/stage-4/evidence/sessions/`:

| Race | Session A log | Session B log |
|---|---|---|
| RACE-01 | `demotion_read_committed_A.txt` | `demotion_read_committed_B.txt` |
| RACE-02 | `demotion_repeatable_read_A.txt` | `demotion_repeatable_read_B.txt` |
| RACE-03 | `demotion_serializable_A.txt` | `demotion_serializable_B.txt` |
| RACE-04 | `suspension_read_committed_A.txt` | `suspension_read_committed_B.txt` |
| RACE-05 | `suspension_repeatable_read_A.txt` | `suspension_repeatable_read_B.txt` |
| RACE-06 | `suspension_serializable_A.txt` | `suspension_serializable_B.txt` |
| RACE-07 | `revocation_read_committed_A.txt` | `revocation_read_committed_B.txt` |
| RACE-08 | `revocation_repeatable_read_A.txt` | `revocation_repeatable_read_B.txt` |
| RACE-09 | `revocation_serializable_A.txt` | `revocation_serializable_B.txt` |
| RACE-10 | `deletion_read_committed_A.txt` | `deletion_read_committed_B.txt` |
| RACE-11 | `deletion_repeatable_read_A.txt` | `deletion_repeatable_read_B.txt` |
| RACE-12 | `deletion_serializable_A.txt` | `deletion_serializable_B.txt` |

Additional evidence:

- Parameterized per-session SQL: `docs/stage-4/evidence/concurrency_session.sql`.
- Race orchestration and assertions: `docs/stage-4/evidence/run_sandbox_review.sh`, especially `reset_two_supers`, `action_for`, and `run_race`.
- Consolidated actual output: `docs/stage-4/evidence/concurrency_results.txt`.
- Full harness output: `docs/stage-4/evidence/sandbox_results.txt`.

## 6. Result matrix

| Operation | READ COMMITTED | REPEATABLE READ | SERIALIZABLE | Total |
|---|---|---|---|---|
| Demotion | PASS — one success, one super remains | PASS — both rejected, two remain | PASS — both rejected, two remain | 3/3 |
| Suspension | PASS — one success, one super remains | PASS — both rejected, two remain | PASS — both rejected, two remain | 3/3 |
| Revocation | PASS — one success, one super remains | PASS — both rejected, two remain | PASS — both rejected, two remain | 3/3 |
| Service-only deletion | PASS — one success, one super remains | PASS — both rejected, two remain | PASS — both rejected, two remain | 3/3 |
| **Total** | **4/4** | **4/4** | **4/4** | **12/12** |

Every race left at least one active super administrator. No race produced zero active super admins.

## 7. Verification limits

- These are actual results from the 2026-11-19 rerun; the original 2026-11-17 race outcomes were reproduced with identical results.
- Only local disposable PostgreSQL 17.11 was tested; hosted Supabase concurrency/network behavior remains unverified.
- Each case used two sessions, two initial super admins, and one operation type against different targets.
- Mixed operation pairs, same-target races, larger concurrency counts, lock timeouts, cancellation, and network failures were not tested.
- Automatic retry/orchestration code was not tested; only the database rejection and documented retry prerequisite were exercised.
- The final-super guarantee relies on callers using the guarded table/procedures at READ COMMITTED. A database superuser can bypass database controls.

No live database was modified, no operator script was executed, and no application was deployed or published.
