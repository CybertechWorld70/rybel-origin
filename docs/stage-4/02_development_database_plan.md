# Stage 4 Controlled Development-Database Plan

**No step below authorizes execution. No target project is currently connected or identified by a project reference, region, or owner.**

## Target environment

Use a new, dedicated hosted Supabase **development** project containing synthetic identities and data only. It must not share a database, Auth users, storage, backups, or credentials with production. The exact project, region, operator, and first super administrator still require nomination and written approval.

## Required approvals and owners

1. Name the development project owner and approve its project reference/region.
2. Approve Migration 0003 for that development project only.
3. Nominate the trusted database operator who will apply migrations and run any later-approved operator procedure.
4. Nominate the first synthetic platform super administrator after that user has signed up.
5. Approve each operator script separately before running it. Stage 4 did not execute either script.

## Preparation checklist

- [ ] PostgreSQL 17 preferred; Stage 4 evidence is from 17.11. PostgreSQL 13+ is the baseline requirement.
- [ ] Supabase Auth provides `auth.users`, `auth.uid()`, and `auth.role()`.
- [ ] Roles `anon`, `authenticated`, and `service_role` exist.
- [ ] `pgcrypto` is available.
- [ ] The target has no conflicting `public` tables, enums, functions, policies, or Rybel triggers. The reviewed sequence assumes a fresh project.
- [ ] Migration tracking is available through the approved CLI/workflow.
- [ ] A backup or point-in-time marker is captured before application.
- [ ] Only synthetic test users and data are present.
- [ ] Service credentials remain server-only; browser code receives only the publishable key.
- [ ] Application deployment/publication remains disabled and separately unauthorized.

## Ordered application plan (future approved run only)

1. Verify the canonical and timestamped files against `docs/stage-4/evidence/migration_checksums.txt` and `supabase/staging/tracked/SHA256SUMS`.
2. Promote only the three files in `supabase/staging/tracked/` into the approved migration workflow. Do not apply the canonical files or proposed Stage 3 draft as additional migrations.
3. Apply versions in ascending order, each as a complete transaction at READ COMMITTED:
   - `20261117000001_foundation_access_control.sql`
   - `20261117000002_platform_access_control.sql`
   - `20261117000003_security_hardening.sql`
4. Read back the migration history through the workflow. For Supabase CLI tracking, verify versions `20261117000001`, `20261117000002`, and `20261117000003` in `supabase_migrations.schema_migrations`; do not hand-insert history rows.
5. Verify 13 public tables, RLS on all of them, three system platform roles, five platform permissions, and 13 system role-permission mappings.
6. Verify authenticated users have no INSERT privilege on `platform_memberships`, no EXECUTE privilege on `write_platform_audit`, and no INSERT/UPDATE/DELETE/TRUNCATE privilege on `platform_audit_logs`.
7. Run the Stage 4 probes against the development project with synthetic users. Adapt connection handling only; preserve expected outcomes and save output. Do not run the harness's local cluster setup against a hosted project.
8. Sign up a synthetic user and confirm exactly one profile, no platform membership, no tenant membership, and `is_platform_admin = false`.
9. Only after separate approval, use the staged bootstrap procedure for the nominated first super admin. Its manual profile insert is now redundant but conflict-safe.
10. Verify one active super admin, two bootstrap audit events, trusted operator metadata, and the compatibility projection for that user only.
11. Re-run application role-visibility checks with synthetic personas and save screenshots before considering any later development release.

## Isolation and retry runbook

Run lifecycle procedures at the default READ COMMITTED isolation. If SQLSTATE `55000` reports that READ COMMITTED is required:

1. Roll back the entire transaction.
2. Begin a new READ COMMITTED transaction.
3. Re-read the membership and authorization state.
4. Retry the intended operation once it is still valid.

Do not retry only the failed statement. Do not catch and ignore the final-super-admin error. A READ COMMITTED last-super conflict is an expected authorization/state conflict, not a transient serialization error to bypass.

## Existing operator scripts after hardening

The scripts are preserved and unexecuted. `decommission_platform_account.sql` still requires its legacy `actor_user_id` variable, but the hardened function does not use that value as the direct operator's identity; it records `session_user` instead. `bootstrap_platform_super_admin.sql` retains a conflict-safe profile insert even though 0003 now creates profiles automatically. Review these operational comments before any separately approved run; do not silently treat the legacy UUID as human attribution.

## Failure and recovery

- Each migration is one transaction. Apply the whole file, never statement-by-statement.
- If a migration fails, its transaction rolls back. Stop, preserve the error, and review a new correction; do not edit 0001 or 0002.
- If a development lifecycle race fails, inspect both session logs and active-super count before retrying.
- If bootstrap fails, no membership or audit changes should remain; correct the nominated user and replay only after review.
- Prefer restoring the pre-application backup/PITR marker for broad recovery. Never delete audit rows as a rollback mechanism.
- Decommission platform access before deleting an auth user because `platform_memberships.user_id` intentionally uses ON DELETE RESTRICT.
