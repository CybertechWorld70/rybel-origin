# Stage 4 Completion Report — Security Hardening and Development Readiness

**Project:** Rybel Origin  
**Evidence package date:** 2026-11-18  
**Implementation validation:** 2026-11-17; disposable PostgreSQL harness and automated Vitest suite rerun on 2026-11-19  
**Status:** Staged for controlled development-database testing only. Not applied to a hosted or live database. Not approved for production, deployment, publication, or release.

## 1. Mandatory safety attestation

- Migration 0001 remains byte-for-byte unchanged: SHA-256 `8aba70c45a62211312c56e37b1002c3be849044ee3cafb4d5e20d91264653d7e`.
- Migration 0002 remains byte-for-byte unchanged: SHA-256 `2af8f905bf48e01c1ffb303f35dbf5430c1b71f073300fdaef95fb8733738eca`.
- `bootstrap_platform_super_admin.sql` remains byte-for-byte unchanged: SHA-256 `cafb427b1cca0155d6c904a176b8d2b06b53c2173780d95b13c2108d0f3bfaeb`.
- `decommission_platform_account.sql` remains byte-for-byte unchanged: SHA-256 `b79ae5fe3b002be7ab87d937e5f16e3793116b95cbd3d1a9a371383692d917ab`.
- These four hashes were checked again on 2026-11-19 and match the Stage 4 records.
- The Stage 3 proposed 0003 draft was not promoted or executed. The reviewed Stage 4 0003 is a separate file.
- No migration was executed against a live or hosted database. No operator script file was executed. No bootstrap procedure was run against a real project.
- No Supabase project was created or modified. No development target, bootstrap operator, or first super administrator was selected or appointed.
- No application was deployed, published, or released. No existing migration was edited to make a test pass.
- All database execution used synthetic data in isolated, disposable PostgreSQL/PGlite environments.

## 2. Stage 4 objectives

1. Review the Stage 3 draft against the actual vulnerabilities rather than assuming the draft was correct.
2. Close audit forgery/mutation, platform privilege escalation, pending-membership self-assignment, cross-user permission enumeration, and last-super-admin concurrency weaknesses.
3. Preserve independent platform, tenant, and branch authorization and keep the compatibility flag non-authoritative.
4. Improve operator attribution without treating client-supplied identity as verified.
5. Add automatic Auth-user profile creation without granting access by default.
6. Prepare ordered, checksum-verified migration artifacts without activating them or creating duplicate definitions.
7. Retain the original 24 tests, add hardening regression coverage, and validate genuine two-session lifecycle races.
8. Prepare a controlled development-database plan without applying anything to a hosted environment.

## 3. Work actually completed

- Inspected the complete Stage 3 proposal, final Migration 0002, reports, operator scripts, and test suite.
- Rejected unsafe draft assumptions, including the `auth.uid() IS NULL` helper bypass and incomplete self-invitation closure.
- Created the separate final staged `supabase/staging/Rybel_Origin_Migration_0003_Security_Hardening.sql`.
- Consolidated membership scope, trusted-procedure, lifecycle, terminal-revocation, and deletion checks in `guard_platform_membership`.
- Removed hosting-style default table/function privileges and re-granted only intended reads and RPC execution.
- Added audit/membership statement-level TRUNCATE triggers in addition to privilege revocation.
- Added the audited `change_platform_membership_role` procedure and protected every super-admin lifecycle path.
- Restricted permission helpers to the caller or a verified service operator.
- Made bootstrap first-time-only and replay-safe.
- Added verified authenticated/direct-operator attribution and `revoked_by_operator` lifecycle integrity.
- Added the `rybel_origin_create_profile` Auth trigger and bounded metadata handling.
- Added three byte-identical timestamped artifacts under `supabase/staging/tracked/` with SHA-256 manifests.
- Added 16 Migration 0003 Vitest regressions, a disposable PostgreSQL 17.11 harness, 24 raw concurrency-session logs, and development readiness/runbook documentation.

The finding-by-finding assessment is in `02_security_hardening_assessment.md`.

## 4. Security issues addressed

| Area | Final staged behavior | Validation status |
|---|---|---|
| Audit forgery | `write_platform_audit` is not executable by `public`, `anon`, `authenticated`, or `service_role`; direct audit inserts are denied | Passed Vitest and disposable PostgreSQL probes |
| Audit mutation/deletion | Table privileges and append-only triggers deny UPDATE/DELETE; statement trigger denies TRUNCATE | Passed authenticated and table-owner probes; expected rows remained |
| Support self-promotion | A support user cannot invite, promote, demote, suspend, revoke, or delete a super admin | Passed all direct probes |
| Pending self-assignment | Self-insert policy removed; authenticated INSERT revoked; every insert requires a trusted procedure and manage permission | Passed for all three system roles and non-super invitation RPCs |
| Cross-user enumeration | Null UID grants nothing; only self or verified service operator can resolve a user's permissions | Passed platform and tenant probes |
| Last-super-admin races | Single `super_admin` role-row lock plus a fresh READ COMMITTED check | 12/12 two-session races passed |
| Stricter isolation | REPEATABLE READ/SERIALIZABLE rejected before mutation with SQLSTATE `55000` | All eight stricter-isolation races rejected safely; two active supers remained |
| Operator attribution | Authenticated actor comes only from `auth.uid()`; direct operator identity comes from verified `session_user` | Passed spoofing and metadata checks |
| Tenant/platform independence | Separate helpers and membership tables; compatibility flag is not read for authorization | Passed application, Migration 0002, and Migration 0003 tests |
| Revoked memberships | Terminal status enforced by trigger and lifecycle procedures | Passed reactivation and lifecycle checks |
| System roles | Seeded role definitions and exact 13 mappings remain protected | Passed all system-role tests |
| Signup profile | One bounded `public.users` row, no memberships, no privileged flag | Passed local synthetic signup, malformed metadata, duplicate, and rollback tests |

**Verification boundary:** these are verified results for the staged SQL in local disposable environments, not claims about a hosted project. A direct membership-TRUNCATE probe is not separately retained; its privilege revocations and statement trigger are present in 0003, while audit TRUNCATE was explicitly tested.

## 5. Final Migration 0003 status

| Artifact | SHA-256 | State |
|---|---|---|
| `supabase/staging/Rybel_Origin_Migration_0003_Security_Hardening.sql` | `30f66e976d1153b3ed36e5b22aaa54ce46f5dccf4d07da95ed2f821627d06cfd` | Final Stage 4 staged migration; unapplied to hosted/live environments |
| `supabase/staging/tracked/20261117000003_security_hardening.sql` | Same | Byte-identical timestamped copy for a future approved workflow |
| `supabase/staging/proposed/PROPOSED_Rybel_Origin_Migration_0003_Stage3_Hardening.sql` | `adb096563c011d11da197f29e59ecc62fb07865dc0b921b1fd1b85c87fa653be` | Preserved Stage 3 draft; not the final migration |

The canonical and timestamped copies must not both be applied to one database. The tracked directory is not an active `supabase/migrations/` directory and does not prove applied-migration history. Hosted migration-history read-back remains unverified.

## 6. Profile trigger implementation

`public.handle_new_auth_user()` runs once after each `auth.users` insert through the uniquely named `rybel_origin_create_profile` trigger.

- Inserts only into `public.users` using the new Auth user's `id` and `email`.
- Accepts `full_name`, `phone`, and `avatar_url` only as optional profile metadata.
- Trims and limits full name to 200 characters, phone to 50, and avatar URL to 2048.
- Treats non-object metadata as `{}`.
- Ignores hostile `role`, `is_platform_admin`, organisation, and similar metadata; no role or membership is created.
- Leaves `users.is_platform_admin` false by default.
- Uses `ON CONFLICT (id) DO NOTHING`, so repeat trigger execution neither duplicates nor overwrites a profile.
- Participates in the signup transaction: a synthetic second-trigger failure rolled back both the Auth identity and profile.

Verified locally: normal metadata, malformed metadata, hostile privilege metadata, duplicate trigger execution, zero default memberships, and transactional rollback. Unverified: real hosted Supabase Auth signup and dashboard behavior.

## 7. Test coverage and results

| Suite | Actual result | Evidence |
|---|---|---|
| Application access/currency tests | 12/12 passed | `evidence/vitest_verbose_results.txt` |
| Routing regression | 1/1 passed | Same |
| Migration 0002 baseline tests | 11/11 passed | Same |
| Migration 0003 hardening tests | 16/16 passed | Same |
| **Total automated tests** | **40/40 passed, 4/4 files; rerun 2026-11-19 at 18:33:57 UTC** | Same |
| Disposable PostgreSQL 17.11 security/profile/lifecycle probes | All recorded probes passed on the 2026-11-19 rerun | `evidence/sandbox_results.txt` |
| Genuine two-session races | 12/12 passed; 24 distinct session logs retained | `evidence/concurrency_results.txt`, `evidence/sessions/` |

No automated test was skipped. The Migration 0002 suite intentionally tests the pre-0003 baseline; its legacy self-invite/bootstrap expectations are superseded when 0003 is applied. Full names, commands, negative cases, and unverified boundaries are in `03_test_and_validation_report.md`; per-race evidence is in `04_concurrency_validation_report.md`.

## 8. Concurrency result summary

| Operation | READ COMMITTED | REPEATABLE READ | SERIALIZABLE |
|---|---|---|---|
| Demotion | Exactly one success; one active super remains | Both rejected with `55000`; two remain | Both rejected with `55000`; two remain |
| Suspension | Exactly one success; one active super remains | Both rejected with `55000`; two remain | Both rejected with `55000`; two remain |
| Revocation | Exactly one success; one active super remains | Both rejected with `55000`; two remain | Both rejected with `55000`; two remain |
| Service-only deletion | Exactly one success; one active super remains | Both rejected with `55000`; two remain | Both rejected with `55000`; two remain |

Every session began with two active super administrators, used a distinct backend PID, overlapped using `pg_sleep(0.75)`, and targeted a different super admin. No PostgreSQL `40001`/`40P01` serialization failure occurred. `55000` is a deliberate isolation-prerequisite error; the caller must roll back and retry the whole transaction at READ COMMITTED, re-reading state first. A READ COMMITTED final-super `P0001` conflict must not be bypassed by blind retry.

## 9. Database permission validation

The disposable harness explicitly simulated hosting-like defaults before migrations: `ALL` on tables and functions for `anon`, `authenticated`, and `service_role`, plus the three roles and Auth helper schema. It then applied 0001, unchanged 0002, and 0003 in order.

Verified outcomes include:

- Anonymous membership read has no table privilege.
- Authenticated membership INSERT, audit function EXECUTE, and internal lock-function EXECUTE are absent.
- Authenticated audit INSERT, UPDATE, single-row DELETE, bulk DELETE, and TRUNCATE fail.
- Table-owner audit UPDATE and bulk DELETE fail append-only triggers; table-owner audit TRUNCATE fails the statement trigger.
- Four expected audit rows remained after the complete audit probe sequence.
- Service role has audit SELECT only at the SQL privilege level; membership TRUNCATE is revoked.
- Direct table-owner membership INSERT/UPDATE outside trusted procedures is rejected.

This is a hosting-like simulation, not verification of the current grants on any real hosted project.

## 10. Files created or updated

### Created or updated for this evidence-package request on 2026-11-18

- `docs/stage-4/01_stage_4_completion_report.md`
- `docs/stage-4/02_security_hardening_assessment.md`
- `docs/stage-4/03_test_and_validation_report.md`
- `docs/stage-4/04_concurrency_validation_report.md`
- `docs/stage-4/evidence/vitest_verbose_results.txt` — fresh verbose 40-test output
- `docs/stage-4/evidence/README.md` — index updated with the fresh verbose test evidence
- `roadmap.md` — evidence-package task tracking

### Existing Stage 4 implementation and evidence used

- `supabase/staging/Rybel_Origin_Migration_0003_Security_Hardening.sql`
- `supabase/staging/tracked/` — three timestamped SQL artifacts, `README.md`, and `SHA256SUMS`
- `src/test/migration-0003.test.ts`
- `docs/stage-4/01_security_hardening_report.md`
- `docs/stage-4/02_development_database_plan.md`
- `docs/stage-4/03_development_readiness_assessment.md`
- `docs/stage-4/evidence/run_sandbox_review.sh`
- `docs/stage-4/evidence/concurrency_session.sql`
- `docs/stage-4/evidence/sandbox_results.txt`
- `docs/stage-4/evidence/concurrency_results.txt`
- `docs/stage-4/evidence/sessions/` — 24 raw logs
- `docs/stage-4/evidence/migration_checksums.txt`
- `docs/stage-4/evidence/vitest_results.txt`

No protected migration or operator script was created, rewritten, or removed for this evidence package.

## 11. Outstanding risks, limitations, and unverified claims

1. **No hosted verification:** hosted grants, Auth signup, migration history, dashboard behavior, and operator workflows have not been tested.
2. **No approved target:** a development project, owner, region, operator, and first synthetic super administrator remain unselected and require written approval.
3. **Operator identity limit:** shared `session_user` values such as `postgres` identify a database role, not an individual human. Person-level attribution requires separately verified operator identity and protected correlation.
4. **Database superuser limit:** a privileged database superuser can disable triggers or alter controls. Append-only claims cover Data API roles and ordinary operator paths.
5. **Isolation requirement:** lifecycle callers must use READ COMMITTED and follow whole-transaction retry instructions. Automated retry behavior was not tested.
6. **Coverage bounds:** races used two sessions, two super admins, and one operation pair at a time. Mixed-operation stress, hosted network behavior, and direct membership-TRUNCATE probing were not separately exercised.
7. **Preserved low-severity 0002 issues:** long policy-name truncation remains because 0002 is immutable. The procedure-local flag remains transaction-local, but the guard also requires current manage permission.
8. **Intentional deletion restriction:** Auth-user deletion remains restricted while platform memberships exist; decommission first. Hosted dashboard deletion is unverified.
9. **Stage 1 MFA:** staff MFA is not represented as active or verified by this database work.
10. **Readiness decision:** conditional GO for a separately approved dedicated development database only; NO-GO for production or public release.

**Final confirmation:** no live database was modified and no deployment or publication occurred.
