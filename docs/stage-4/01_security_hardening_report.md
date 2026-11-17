# Stage 4 Security Hardening Report

Date: 2026-11-17  
Scope: staged SQL, typed database boundaries, disposable PostgreSQL 17.11 validation.  
No live database was modified. No operator script file was executed. No application was published or deployed.

## Preservation attestation

- Migration 0001 SHA-256 remains `8aba70c45a62211312c56e37b1002c3be849044ee3cafb4d5e20d91264653d7e`.
- Migration 0002 SHA-256 remains `2af8f905bf48e01c1ffb303f35dbf5430c1b71f073300fdaef95fb8733738eca`.
- Migration 0001 notes and both operator scripts retain their Stage 3 hashes.
- The Stage 3 proposed 0003 remains separate and unchanged at `supabase/staging/proposed/PROPOSED_Rybel_Origin_Migration_0003_Stage3_Hardening.sql`.
- The reviewed Stage 4 migration is a new file: `supabase/staging/Rybel_Origin_Migration_0003_Security_Hardening.sql`, SHA-256 `30f66e976d1153b3ed36e5b22aaa54ce46f5dccf4d07da95ed2f821627d06cfd`.

## Review of the proposed draft against actual SQL

| Finding | Draft assessment | Final Stage 4 resolution |
|---|---|---|
| S3-01 audit/helper EXECUTE | Direction correct, but service-role defaults remained on internal helpers | Revoke internal EXECUTE from `public`, `anon`, `authenticated`, and `service_role`; retain only intended helper/RPC grants |
| S3-02 table privileges/TRUNCATE | Correctly removed anonymous/authenticated defaults | Also remove service-role audit writes; keep audit reads; block audit/membership TRUNCATE with statement triggers |
| S3-03 support-to-super escalation | Separate super-scope trigger closed the path | Consolidate scope, procedure, lifecycle, and deletion checks in the existing membership guard so every path uses one ordered implementation |
| S3-04 last-super concurrency | READ COMMITTED restriction is necessary | Keep the `platform_roles` super-admin row lock; reject stricter isolation before mutation with SQLSTATE `55000` and an explicit whole-transaction retry hint |
| S3-05 cross-user helper enumeration | Draft still allowed any query when `auth.uid() is null` | Require either matching `auth.uid()` or verified service-operator status; null UID alone grants nothing |
| S3-06 bootstrap replay | First-time-only/replay design correct | Retain, with procedure-only insertion and trusted attribution |
| S3-07 pending self-assignment | **Not resolved for non-super roles** | Drop the self-insert policy, revoke authenticated INSERT, and require trusted procedures for every membership insert/update |
| S3-08 operator attribution | Draft did not implement it | `actor_id` comes only from `auth.uid()`; direct operators use verified `session_user`; legacy UUID arguments cannot spoof either identity |
| S3-09 migration tracking | No active tracking path | Add ordered, checksum-verified timestamped artifacts under `supabase/staging/tracked/`; no activation |
| S3-10 auth-user deletion RESTRICT | Intentional | Preserve; decommission before auth-user deletion |
| S3-11 automatic profile | Absent | Add a uniquely named `auth.users` AFTER INSERT trigger that creates only `public.users` |
| S3-12 long policy names | Cosmetic | Unchanged because 0002 is immutable in this stage |
| S3-13 lifecycle/procedure-flag tidy-up | Low risk | Replacement lifecycle constraint removes the redundant check; the local procedure flag still requires both the flag and manage permission |

## Final security behavior

### Audit integrity

Authenticated and anonymous roles cannot call the audit writer or insert audit rows. Update, single-row delete, bulk delete, and TRUNCATE are denied by privileges and/or triggers. The service role has audit SELECT only. Direct table-owner UPDATE/DELETE/TRUNCATE probes also failed, and all expected rows remained.

A privileged database superuser can always disable triggers or alter the database. Append-only enforcement therefore covers Data API roles and ordinary operator paths; it is not a claim that a hosting superuser cannot bypass database controls.

### Membership and tenant independence

Self-invitation is removed for every platform role. Only trusted procedures write memberships. Only a verified service operator or active super administrator can manage a super-admin membership; support cannot invite, demote, suspend, revoke, or delete one. A new audited `change_platform_membership_role` RPC provides a controlled demotion path.

Platform permission resolution reads only platform memberships/roles. Tenant and branch helpers remain separate. Tenant administration and even a deliberately inconsistent `users.is_platform_admin = true` value produced no platform permission in the probes. Platform membership created no tenant membership.

Revoked rows remain terminal. Seeded system roles and their 13 exact role-permission mappings remain protected.

### Last-super-admin concurrency mechanism

Every mutation that can remove the final active super admin calls `assert_super_admin_remains`, which locks the single `super_admin` row in `platform_roles` with `FOR UPDATE` and then checks for another active super admin. The lock is held to transaction end.

At READ COMMITTED, the second waiter sees the first transaction's committed membership state after the lock is released. Two genuine concurrent sessions targeting different super admins therefore produce exactly one successful demotion, suspension, revocation, or service-only deletion and leave one active super admin.

REPEATABLE READ and SERIALIZABLE cannot refresh an earlier transaction snapshot after waiting. The migration therefore refuses those isolation levels before mutation using SQLSTATE `55000`, message `Super-admin membership changes require READ COMMITTED isolation`. The caller must roll back and retry the **whole transaction** at READ COMMITTED. Retrying only the failed statement, or blindly retrying at the same stricter isolation, is unsafe and unsupported.

Evidence: 12/12 two-session races passed across four operations and three isolation levels. Each raw log records a distinct backend PID and an initial two-super snapshot. See `evidence/concurrency_session.sql`, `evidence/concurrency_results.txt`, and `evidence/sessions/`.

### Operator attribution and hosting limitation

For an authenticated caller, `auth.uid()` is the only accepted audit actor and `revoked_by` value. A differing `_actor_id` is rejected. For a direct service/database operator, `actor_id` and `revoked_by` remain NULL; `revoked_by_operator` and audit metadata record the database-verified `session_user`. The old UUID argument is ignored for direct-operator identity, preserving call compatibility without trusting it.

Hosted database roles may be shared (for example `postgres` or a service role), so `session_user` does not prove which human operated the connection. Person-level attribution requires a separately authenticated operator service with verified identity and protected audit correlation. Arbitrary ticket references or client metadata are not treated as identity.

### Automatic profile creation

`rybel_origin_create_profile` runs after `auth.users` insertion and inserts only `public.users`. It does not create platform, organisation, or branch access and leaves the compatibility flag false. Optional full name, phone, and avatar metadata are trimmed and bounded; non-object metadata becomes an empty object. `ON CONFLICT (id) DO NOTHING` prevents duplicate profile rows without overwriting an existing profile.

Tests covered normal metadata, malformed metadata, hostile role/admin/organisation metadata (all ignored), repeated auth-trigger execution, absence of default memberships, and a synthetic second-trigger failure that rolled back both the auth identity and profile.

## Actual test results

- Full Vitest run: **40/40 tests passed** in 4 files. This retains all 24 pre-Stage-4 tests and adds 16 Migration 0003 regression tests. Raw output: `evidence/vitest_results.txt`.
- Disposable PostgreSQL 17.11 harness: **all probes passed**, including 12 genuine two-session races. Raw output: `evidence/sandbox_results.txt`.
- The harness recreates hosting-like default table/function privileges before applying 0001, 0002, and 0003 in order. It invokes underlying procedures only; it never runs either operator script file.
- Timestamped copies compare byte-for-byte with the canonical staged files. Full hashes: `evidence/migration_checksums.txt`.
