# 2. Migration & Dependency Checklist

## Prerequisites (target project)
- [ ] PostgreSQL ≥ 13 (`gen_random_uuid`); sandbox validated on 17.
- [ ] `auth` schema with `auth.users`, `auth.uid()`, `auth.role()`.
- [ ] Roles `anon`, `authenticated`, `service_role` exist.
- [ ] `pgcrypto` available (0001/0002 use `create extension if not exists`).
- [ ] Fresh database: no existing `public.organisations`, `public.users`, enum types, etc.

## Ordering
1. 0001 — creates enums, 8 tables, `set_updated_at()`, RLS on (no policies).
2. 0002 — depends on: `public.users`, `organisations`, `branches`, `roles`, `permissions`, `role_permissions`, `organisation_memberships`, `branch_memberships`, `set_updated_at()`, the three roles, `auth.*`.
3. Proposed 0003 — depends on every 0002 function it replaces/revokes.
4. Operator script `bootstrap_platform_super_admin.sql` — after the first auth user signs up.

## Foreign keys & triggers
- [x] `platform_memberships.user_id`, `revoked_by` → `users` RESTRICT; `users.id` → `auth.users` CASCADE (cascade is blocked while a platform membership exists — intended).
- [x] `platform_role_permissions` FKs RESTRICT.
- [x] `platform_audit_logs` has no FKs (append-only by design).
- [x] Trigger order on `platform_memberships` (alphabetical, BEFORE): `platform_memberships_guard` → `…_guard_super_scope` (0003) → `…_no_truncate` (statement) → `…_set_updated_at`; AFTER `…_sync_user_flag`. Verified working in sandbox.
- [x] `users_platform_admin_projection` (BEFORE) and `users_set_updated_at` coexist.

## Idempotency & tracking
- [ ] 0001 and 0002 are **not re-runnable** (plain `create type/table/policy`). Second run of 0002 fails at line 10 and rolls back fully — safe, but must be applied exactly once.
- [ ] No tracking yet: once approved, copy files into the timestamped migrations folder so the platform records them (S3-09).
- [x] Each file is one transaction (`begin … commit`): partial application is not possible unless run statement-by-statement.

## Missing dependencies
- [ ] Profile auto-creation on sign-up (S3-11) — needed before live sign-in.
- [ ] Tenant write procedures (none exist; tenant tables are read-only by design).
