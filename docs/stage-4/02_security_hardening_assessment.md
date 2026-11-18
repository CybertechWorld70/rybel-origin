# Stage 4 Security Hardening Assessment

**Assessment date:** 2026-11-18  
**Basis:** Stage 3 findings, final staged Migration 0003, 40/40 passing Vitest tests rerun on 2026-11-18, and the retained disposable PostgreSQL 17.11 evidence from 2026-11-17.  
**Scope boundary:** “Passed” means verified in local disposable environments with synthetic data. It does not mean verified on a hosted project.

## 1. Review conclusion

The final Stage 4 migration materially addresses the Critical and High Stage 3 findings and the pending-membership, enumeration, bootstrap, attribution, and profile gaps. The Stage 3 proposal was not accepted blindly: the final migration additionally closes non-super self-invitation and the draft's null-UID permission-helper bypass, and consolidates super-scope checks in one membership guard.

Migration 0001, Migration 0002, the Stage 3 draft, and both operator scripts remain preserved. The final Migration 0003 is staged but unapplied to any hosted/live database.

## 2. Stage 3 finding traceability

Test identifiers are defined in `03_test_and_validation_report.md`. `PG` refers to a named probe in `docs/stage-4/evidence/sandbox_results.txt`; `RACE` refers to `04_concurrency_validation_report.md`.

| Original finding | Severity | Stage 4 remediation | Relevant SQL / function / policy | Test covering the fix | Test result | Remaining limitation |
|---|---|---|---|---|---|---|
| **S3-01 — audit/helper EXECUTE exposed by hosting defaults; audit forgery possible** | Critical | Revoke internal function EXECUTE from `public`, `anon`, `authenticated`, and `service_role`; preserve only intended helper/RPC grants | 0003 lines 9–27; `write_platform_audit`, `lock_super_admin_role`, `assert_super_admin_remains`, trigger/helper revocations | M3-01, M3-02; PG “forged audit function write denied” | **PASS:** direct function forgery and direct INSERT denied; privilege checks false | Actual hosted default grants not inspected |
| **S3-02 — default table privileges permit audit/membership modification, deletion, and TRUNCATE** | High | Revoke all table privileges from `anon`/`authenticated`, re-grant SELECT only to authenticated, make service audit SELECT-only, revoke service membership TRUNCATE, add statement TRUNCATE triggers | 0003 lines 29–48, 53–72; `prevent_platform_truncate`; `platform_audit_logs_no_truncate`; `platform_memberships_no_truncate` | M3-02; PG audit INSERT/UPDATE/single+bulk DELETE/TRUNCATE and table-owner probes | **PASS for audit and authenticated paths:** rows remained intact; **membership TRUNCATE not separately probed** | Direct membership-TRUNCATE evidence should be added before hosted sign-off; database superuser can bypass triggers |
| **S3-03 — support user can self-promote to super_admin or remove a super admin** | Critical | One guard covers INSERT/UPDATE/DELETE and requires active super admin or verified service operator for every super-scope change; support's manage permission alone is insufficient | `guard_platform_membership`; `is_active_super_admin`; `invite_platform_membership`; `change_platform_membership_role`; suspend/revoke procedures | M3-03; PG support invite/demote/suspend/revoke/delete probes | **PASS:** all five escalation/removal paths denied; original super and support rows stayed active | Hosted support workflow not tested |
| **S3-04 — last-super-admin check fails under REPEATABLE READ concurrency** | High | Lock the single `platform_roles` super-admin row, then check active state at READ COMMITTED; reject stale-snapshot isolation before mutation with SQLSTATE `55000` and whole-transaction retry hint | `lock_super_admin_role`; `assert_super_admin_remains`; `guard_platform_membership` | M2-08, M2-09, M3-12; RACE-01 through RACE-12 | **PASS:** 12/12 races; exactly one RC mutation succeeds; stricter isolation rejects both before mutation | Only READ COMMITTED supported; retry orchestration itself not automated |
| **S3-05 — helpers permit cross-user platform/tenant permission enumeration** | Medium | Require `_user_id = auth.uid()` or verified service-operator status; null UID alone grants nothing | `has_platform_permission`; `is_active_organisation_member`; `has_organisation_permission`; `has_branch_permission` | M3-08; PG cross-user platform/tenant probes | **PASS:** other-user queries return false; own tenant query remains true | Service-operator cross-user resolution is intentional; hosted claims mapping unverified |
| **S3-06 — bootstrap replay/second bootstrap creates extra access and duplicate audits** | Medium | Require service operator, lock super role, return existing active membership idempotently, reject a different second bootstrap, and use invite/activate thereafter | `bootstrap_platform_super_admin` | M3-10; PG replay and second-bootstrap probes | **PASS:** replay adds zero audit rows; second user rejected as already bootstrapped | No bootstrap procedure run against a real project; operator script unexecuted |
| **S3-07 — users can create their own pending membership with an unauthorized role** | Medium | Drop self-insert policy, revoke authenticated INSERT, and require trusted procedure plus manage permission for every role, not only super admin | Dropped policy `Users create only their own invited membership`; `guard_platform_membership`; `invite_platform_membership` | M3-01, M3-04, M3-05; PG self-assignment for all three roles and non-super RPC | **PASS:** no self-assigned row stored; direct active creation/update also denied | Invitation UI/social workflow not tested; no legitimate self-service invitation remains |
| **S3-08 — operator attribution trusts a supplied UUID and lacks reliable direct-operator identity** | Medium | Use only `auth.uid()` for authenticated actor; reject mismatched actor UUID; for direct operators store verified `session_user` in `revoked_by_operator` and trusted audit metadata | `write_platform_audit`; `revoke_platform_membership`; `decommission_platform_account`; lifecycle CHECK with `revoked_by_operator` | M3-06, M3-07; PG operator revocation/audit probes | **PASS:** spoofed UUID rejected/ignored as appropriate; actor null for direct operator; `database_session` and session role recorded | Shared database roles do not identify a human; arbitrary ticket/client metadata intentionally not trusted |
| **S3-09 — no timestamped migration-tracking path** | Medium | Add ordered timestamped copies and SHA-256 manifests while keeping canonical staging copies; document one-time promotion and history read-back | `supabase/staging/tracked/20261117000001…0003`; `tracked/SHA256SUMS`; `tracked/README.md` | Hash verification and `migration_checksums.txt`; development plan step 4 | **PASS for staged artifact identity; NOT RUN for hosted tracking** | Tracked directory is inactive; no `supabase_migrations.schema_migrations` read-back performed |
| **S3-10 — membership RESTRICT prevents Auth-user deletion** | Medium | Preserve intentionally; require platform decommission before Auth-user deletion | Existing 0002 `platform_memberships.user_id ON DELETE RESTRICT`; development plan failure/recovery section | M2-08 exercises decommission/final-super behavior | **Intentional behavior retained, not a defect fix; no new direct Auth-deletion probe** | Hosted dashboard deletion remains unverified |
| **S3-11 — no automatic profile on Auth signup** | Medium | Add uniquely named AFTER INSERT trigger; create only bounded `public.users` profile; conflict-safe; no default access or privileged flag | `handle_new_auth_user`; `rybel_origin_create_profile` | M3-14, M3-15, M3-16; PG signup/metadata/duplicate/rollback probes | **PASS locally:** sanitized profile, zero memberships, no duplicates, full rollback on synthetic failure | Real hosted Auth signup and trigger coexistence unverified |
| **S3-12 — seven policy names exceed 63 characters** | Low | No SQL change because Migration 0002 had to remain byte-for-byte unchanged | Existing 0002 policy names | PostgreSQL apply emitted identifier-truncation NOTICEs | **CONFIRMED STILL PRESENT** | Cosmetic/drop-by-name operational risk remains for a future separately reviewed migration |
| **S3-13 — redundant lifecycle CHECK and procedure flag remains transaction-local** | Low | Replacement lifecycle constraint removes the redundant check; membership guard requires both procedure flag and current manage permission | `platform_memberships_lifecycle_integrity`; `guard_platform_membership`; procedures using `set_config(..., true)` | M3-05, M3-11; PG trusted-procedure and terminal-revocation probes | **PARTIALLY ADDRESSED:** direct non-procedure writes and revoked reactivation denied | Transaction-local flag remains by design; no exploit was found, but flag-only behavior was not separately fuzz-tested |

## 3. Additional required controls

| Control | Implementation | Evidence and result | Limitation |
|---|---|---|---|
| Platform administration requires active platform membership and role permission | `has_platform_permission` joins active memberships, role mappings, and permissions | A-05, A-09, A-10, M3-09 — **PASS** | Synthetic/application checks plus local DB only |
| Tenant administrator receives no automatic platform access | Platform helpers do not read organisation roles | A-07, M2-11, M3-09; PG independence probe — **PASS** | Hosted persona checks not run |
| Platform membership implies no tenant membership | Separate membership tables/helpers | A-08, M3-09 — **PASS** | No hosted organization provisioning workflow tested |
| `users.is_platform_admin` cannot independently authorize | Authorization functions never read the compatibility flag; projection remains synchronized | A-06, M3-09; PG forged-flag probe — **PASS** | Flag remains a compatibility projection only |
| Revoked memberships remain revoked | Terminal guard plus lifecycle procedure filters | A-09, M2-06, M3-11; PG reactivation probe — **PASS** | Physical service-only deletion is separate and still guarded for final super |
| System roles and exact seeds remain protected | Existing immutable role/mapping triggers retained; 13 mappings checked | M2-01, M2-02, M3-13; PG three-role probes — **PASS** | A database superuser can alter controls |
| Audit actor cannot cascade through a user foreign key | `actor_id` remains plain nullable UUID with no FK | M2-10 — **PASS** | Person-level identity still depends on verified Auth/operator context |

## 4. Security mechanism notes

### Audit integrity

Privileges deny untrusted write paths, and triggers provide a second barrier for ordinary table-owner paths. This is not a claim that a hosting superuser cannot disable triggers. The retained audit probe finished with all four expected rows intact.

### Last-super-admin serialization

Every operation that can remove the final active super admin calls `assert_super_admin_remains`, which obtains the `super_admin` role-row lock and checks for another active super admin. At READ COMMITTED, a waiter sees the first transaction's committed membership state after the lock is released. REPEATABLE READ and SERIALIZABLE cannot refresh the old snapshot after waiting, so 0003 rejects them before mutation with `55000`.

A caller receiving `55000` must roll back the entire transaction, begin at READ COMMITTED, re-read authorization/membership state, and retry only if still valid. Retrying one statement or ignoring a final-super `P0001` error is unsafe.

### Operator attribution

For authenticated calls, `actor_id` and `revoked_by` derive only from `auth.uid()`. For direct service/database operation, those user fields remain null and the verified database `session_user` is stored separately. A value such as `postgres` is a database role, not proof of which human acted.

### Profile creation

The trigger ignores role/admin/organisation metadata and creates no platform, organisation, or branch access. `ON CONFLICT DO NOTHING` prevents duplicate profile creation without overwriting an existing profile. Signup failure rollback was tested with a synthetic second trigger, not a hosted Auth failure.

## 5. Assessment decision

- **Critical/High findings:** supported by staged implementation and passing local test evidence.
- **Medium findings:** S3-05 through S3-08 and S3-11 have passing local evidence; S3-09 is prepared but hosted tracking is unverified; S3-10 is intentional and documented.
- **Low findings:** S3-12 remains; S3-13 is partially addressed with a documented residual.
- **Release decision:** conditional development-only readiness. This is not production certification.

No live database was modified, no operator script was executed, and no deployment or publication occurred.
