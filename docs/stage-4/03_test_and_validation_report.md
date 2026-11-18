# Stage 4 Test and Validation Report

**Report date:** 2026-11-18  
**Fresh automated run:** 2026-11-18 12:04:26 UTC — **40/40 tests passed in 4/4 files**  
**Disposable PostgreSQL run:** 2026-11-17 08:52:32–08:52:48 UTC — **all recorded probes and 12/12 races passed**  
**Data:** synthetic only. No live/hosted database or operator script file was used.

## 1. Test environments

### Automated Vitest environment

- Runner: Vitest 4.1.11, invoked through Bun 1.4.4.
- Default DOM environment: `jsdom`; migration files explicitly use `@vitest-environment node`.
- Migration database: in-process PGlite (`@electric-sql/pglite` declared as `^0.5.16`) with the `pgcrypto` extension.
- Migration order: canonical staged 0001, unchanged 0002, then final 0003 for the 0003 suite. The 0002 suite intentionally applies only 0001 + 0002 to retain its baseline regressions.
- Auth scaffold: synthetic `auth.users`, `auth.uid()`, and `auth.role()` backed by test JWT-claim settings.
- Roles: synthetic `anon`, `authenticated`, and `service_role`.
- The 0003 PGlite setup also grants hosting-like default `ALL` table/function privileges before applying migrations.
- Raw fresh output: `docs/stage-4/evidence/vitest_verbose_results.txt`.
- Original Stage 4 summary output: `docs/stage-4/evidence/vitest_results.txt`.

### Genuine multi-session PostgreSQL environment

- Server: PostgreSQL **17.11**, confirmed through `show server_version` in the harness.
- Database: synthetic `rybel_s4`, recreated for the run.
- Cluster location: `/tmp/rybel-origin-stage-4`; Unix socket only, port `55434`, `listen_addresses=''`.
- Local initialization reported `trust` authentication for the isolated local cluster; this was not a hosted configuration.
- Roles: `anon`, `authenticated`, and `service_role` (`BYPASSRLS` in the disposable harness).
- Hosting-like default simulation: before migrations, `ALL` on tables and functions granted to all three roles.
- Auth scaffold: `auth.users(id,email,phone,raw_user_meta_data)` plus claim-backed `auth.uid()` and `auth.role()`.
- SQL files applied in order with `ON_ERROR_STOP=1`: 0001, unchanged 0002, final 0003.
- Two-session races used independent concurrent `psql` processes and distinct backend PIDs, not sequential statements in one connection.
- Cleanup trap stops the disposable cluster. The harness never executes either operator script file; it calls underlying procedures only.
- Raw output: `docs/stage-4/evidence/sandbox_results.txt`; harness: `docs/stage-4/evidence/run_sandbox_review.sh`.

**Hosted default permissions were simulated, not verified against a real project.**

## 2. Complete automated test inventory — 40/40 passed

### Application access and currency — 12 tests

| ID | Full test name | Outcome |
|---|---|---|
| A-01 | `tenant and branch access > branch role overrides org role` | PASS |
| A-02 | `tenant and branch access > suspended branch membership grants nothing beyond org role` | PASS |
| A-03 | `tenant and branch access > no cross-org access` | PASS |
| A-04 | `tenant and branch access > tenant permissions evaluate without using platform permissions` | PASS |
| A-05 | `independent platform access > active platform membership reaches admin without any tenant membership` | PASS |
| A-06 | `independent platform access > users.is_platform_admin alone grants no platform access` | PASS |
| A-07 | `independent platform access > tenant administrator does not automatically receive platform access` | PASS |
| A-08 | `independent platform access > platform membership does not imply applicant, officer, manager or tenant-admin membership` | PASS |
| A-09 | `independent platform access > suspended and revoked platform memberships grant nothing` | PASS |
| A-10 | `independent platform access > support can manage memberships but cannot read audit; auditor is the reverse` | PASS |
| A-11 | `independent platform access > dual platform and tenant memberships remain valid in separate scopes` | PASS |
| A-12 | `currency > uses tenant currency` | PASS |

Source: `src/test/rybel-access.test.ts`.

### Routing — 1 test

| ID | Full test name | Outcome |
|---|---|---|
| R-01 | `App routing > matches a page for / instead of falling back to not found` | PASS |

Source: `src/test/app-routing.test.tsx`.

### Migration 0002 baseline — 11 tests

| ID | Full test name | Outcome |
|---|---|---|
| M2-01 | `Migration 0002 platform access control > seeds exactly the approved system-role permission sets` | PASS |
| M2-02 | `Migration 0002 platform access control > protects every seeded system role and its permission mapping` | PASS |
| M2-03 | `Migration 0002 platform access control > allows an authenticated user to insert only their own invited membership` | PASS |
| M2-04 | `Migration 0002 platform access control > restricts direct active creation even for a service operator` | PASS |
| M2-05 | `Migration 0002 platform access control > activates through the trusted procedure and synchronizes the compatibility flag` | PASS |
| M2-06 | `Migration 0002 platform access control > makes revocation terminal and records both revocation fields` | PASS |
| M2-07 | `Migration 0002 platform access control > prohibits authenticated physical deletion` | PASS |
| M2-08 | `Migration 0002 platform access control > prevents removing the final active super administrator` | PASS |
| M2-09 | `Migration 0002 platform access control > serializes super-admin changes with a row lock on platform_roles` | PASS |
| M2-10 | `Migration 0002 platform access control > keeps platform audit logs append-only with a foreign-key-free actor UUID` | PASS |
| M2-11 | `Migration 0002 platform access control > evaluates tenant administration independently from platform administration` | PASS |

Source: `src/test/migration-0002.test.ts`.

**Baseline caveat:** M2-03 and M2-06 intentionally describe behavior before 0003. Final 0003 removes self-invitation and makes bootstrap first-time-only; M3-01/M3-04 and M3-10 verify the hardened behavior.

### Migration 0003 hardening — 16 tests

| ID | Full test name | Outcome |
|---|---|---|
| M3-01 | `Migration 0003 security hardening > removes hosting default privileges and every pending self-assignment path` | PASS |
| M3-02 | `Migration 0003 security hardening > blocks forged audit writes, updates, single and bulk deletes, and truncate` | PASS |
| M3-03 | `Migration 0003 security hardening > prevents support from promoting itself or changing, suspending, revoking and deleting a super admin` | PASS |
| M3-04 | `Migration 0003 security hardening > denies unprivileged invitation RPCs even for non-super roles` | PASS |
| M3-05 | `Migration 0003 security hardening > requires trusted procedures for direct active creation and operator updates` | PASS |
| M3-06 | `Migration 0003 security hardening > uses only verified database-session identity for direct operator attribution` | PASS |
| M3-07 | `Migration 0003 security hardening > rejects a spoofed actor id for an authenticated lifecycle caller` | PASS |
| M3-08 | `Migration 0003 security hardening > prevents cross-user platform and tenant permission enumeration` | PASS |
| M3-09 | `Migration 0003 security hardening > keeps tenant administration, platform administration and the compatibility flag independent` | PASS |
| M3-10 | `Migration 0003 security hardening > makes bootstrap first-time-only and replay-safe without duplicate audit rows` | PASS |
| M3-11 | `Migration 0003 security hardening > allows a second super through invitation and makes revocation terminal` | PASS |
| M3-12 | `Migration 0003 security hardening > audits demotion and protects the final super administrator` | PASS |
| M3-13 | `Migration 0003 security hardening > keeps system role definitions and exact permission mappings immutable` | PASS |
| M3-14 | `Migration 0003 security hardening > creates a bounded profile from optional metadata and no access memberships` | PASS |
| M3-15 | `Migration 0003 security hardening > handles malformed optional metadata and repeated auth insert triggers without duplicates` | PASS |
| M3-16 | `Migration 0003 security hardening > rolls back both auth identity and profile when a signup trigger fails` | PASS |

Source: `src/test/migration-0003.test.ts`.

## 3. Security and database-permission validation

### Audit permission and append-only tests

The following disposable PostgreSQL probes all passed:

1. Authenticated forged `write_platform_audit` call — permission denied.
2. Direct authenticated audit INSERT — permission denied.
3. Authenticated audit UPDATE — permission denied/append-only rejection.
4. Authenticated single-row DELETE — denied.
5. Authenticated bulk DELETE — denied.
6. Authenticated TRUNCATE — denied.
7. Table-owner UPDATE — `Platform audit logs are append-only`.
8. Table-owner bulk DELETE — same append-only rejection.
9. Table-owner TRUNCATE — `TRUNCATE is prohibited on platform_audit_logs`.
10. Post-probe row count — four expected rows remained.

M2-10 also verifies plain nullable UUID `actor_id` with no foreign key. M3-01 verifies authenticated EXECUTE is absent for the audit writer and lock helper.

### Privilege-escalation tests

M3-03 and the PostgreSQL harness verify that a synthetic active support user cannot:

- invite itself as `super_admin`;
- demote an active super admin;
- suspend an active super admin;
- revoke an active super admin;
- delete an active super admin.

M3-01/M3-04/M3-05 additionally cover pending self-assignment for all three platform roles, non-super invitation without manage permission, direct active INSERT, and direct operator UPDATE outside a trusted procedure.

### Platform-versus-tenant authorization tests

- A-04 through A-11 cover application-scope separation, dual membership, role-specific permissions, and the non-authoritative compatibility flag.
- M2-11 and M3-09 execute database helper checks showing platform A = true, platform tenant-admin B = false, tenant A = false, tenant B = true, including a deliberately forged compatibility flag on B.
- M3-08 verifies other-user platform/tenant probes return false while a user's own active tenant query returns true.
- The disposable harness also verifies anonymous membership read has no table privilege.

### Profile creation tests

M3-14 through M3-16 and the PostgreSQL probes cover:

- trimming/bounding optional metadata;
- hostile `is_platform_admin`, `role`, and organisation metadata being ignored;
- `is_platform_admin = false` after signup;
- zero platform and tenant memberships after signup;
- malformed non-object metadata;
- repeated insert-trigger execution without duplicate or overwritten profiles;
- a synthetic second-trigger failure rolling back both Auth identity and profile.

### Bootstrap, migration, lifecycle, and seed tests

- M3-10: same-user bootstrap replay is idempotent and writes no duplicate audits; a different second bootstrap fails.
- M3-11/M3-12: controlled second-super invitation, terminal revocation, audited demotion, and final-super protection.
- M2-01/M2-02/M3-13: exact role permissions and immutable system roles/mappings; 13 mappings remain.
- Disposable apply: 0001, unchanged 0002, and 0003 succeeded in order on PostgreSQL 17.11.
- Timestamped artifacts have source-matching SHA-256 records in `migration_checksums.txt` and `tracked/SHA256SUMS`.
- Twelve genuine concurrent races are documented separately in `04_concurrency_validation_report.md`; all passed.

## 4. Negative tests and expected failures

Negative outcomes below are expected security results, not suite failures.

| Operation | Expected and observed outcome |
|---|---|
| Pending self-insert as super/support/auditor | Permission denied or trusted-procedure rejection |
| Unprivileged invitation RPC | `platform.memberships.manage is required` |
| Direct active membership INSERT or direct UPDATE | Trusted-procedure rejection |
| Forged audit function call or direct audit INSERT | Permission denied |
| Audit UPDATE/DELETE/TRUNCATE | Privilege denial and/or append-only/prohibited error |
| Support manages a super-admin row | Super-admin/service-operator requirement error |
| Cross-user permission helper query | `false`, not the other user's permission state |
| Spoofed authenticated actor UUID | `The actor id cannot differ from the authenticated caller` |
| Second bootstrap after another active super exists | `Platform already bootstrapped; use invite and activate procedures` |
| Reactivate revoked membership | Terminally revoked rejection |
| Mutate seeded system role/mapping | Immutable-role rejection |
| Final-super demotion/removal | Operation rejected; at least one active super remains |
| Lifecycle mutation at REPEATABLE READ/SERIALIZABLE | SQLSTATE `55000`; roll back and retry entire transaction at READ COMMITTED |
| Synthetic signup second-trigger failure | Error surfaced; zero Auth and profile rows remain |

## 5. Reproduction commands

Run from the project root.

### Automated suite

```bash
NO_COLOR=1 bunx vitest run --reporter=verbose
```

The fresh evidence file was produced with:

```bash
set -o pipefail
NO_COLOR=1 bunx vitest run --reporter=verbose 2>&1 | tee docs/stage-4/evidence/vitest_verbose_results.txt
```

### Disposable PostgreSQL 17 harness

```bash
bash docs/stage-4/evidence/run_sandbox_review.sh
```

This harness requires local PostgreSQL 17 client/server binaries and the sandbox permissions used by the script. It recreates `/tmp/rybel-origin-stage-4`, overwrites the Stage 4 sandbox/concurrency output files, and uses only its own Unix-socket cluster. **Never adapt its connection variables to a hosted/live project. Never run either operator script file.**

### Protected-file and tracked-copy hashes

```bash
sha256sum supabase/staging/Rybel_Origin_Migration_0001_Foundation_Access_Control.sql \
  supabase/staging/Rybel_Origin_Migration_0002_Platform_Access_Control.sql \
  supabase/staging/bootstrap_platform_super_admin.sql \
  supabase/staging/decommission_platform_account.sql

(cd supabase/staging/tracked && sha256sum -c SHA256SUMS)
```

Expected protected hashes are recorded in `docs/stage-4/evidence/migration_checksums.txt`.

## 6. Skipped, incomplete, and unverified checks

- **Skipped tests:** none in the 40-test automated run; no skipped race among the 12 recorded races.
- **Concurrency rerun boundary:** the 12 races are retained actual results from 2026-11-17; only the 40-test Vitest suite was rerun on 2026-11-18 for this package.
- **Hosted database:** no hosted migration application, default-grant inspection, RLS probe, or migration-history read-back was performed.
- **Hosted Auth:** no real hosted signup, email confirmation, dashboard trigger behavior, or Auth-user deletion was tested.
- **Operator workflows:** neither operator script ran; no real bootstrap, nominated operator, or first super administrator was used.
- **Browser/MFA:** no new Stage 4 browser evidence was captured; Stage 2's unretained browser claims remain unverified, and staff MFA is not verified active.
- **Coverage gaps:** direct membership TRUNCATE is implemented but not separately logged; mixed-operation stress, automated retry logic, and more than two concurrent sessions were not tested.
- **Attribution:** database-role attribution was verified; individual human attribution on shared hosted roles was not and cannot be inferred.

All claimed passes above are backed by the named test source and retained output. No result is asserted for a live or hosted environment.
