# Stage 5.4 — Database Security, RLS, and Grants Report

**Status: BLOCKED for real database verification.** The target is unavailable, so no PostgreSQL catalog query or direct SQL security test was performed during Stage 5.

## Actual Stage 5 catalog checks

| Requested verification | Result | Evidence boundary |
|---|---|---|
| RLS enabled/forced for relevant tables | NOT INSPECTED | No `pg_class`/`pg_tables` or table queries. |
| Actual `pg_policies` rows and policy expressions/roles/commands | NOT INSPECTED | Migration source is not proof of live policy state. |
| Table and column grants | NOT INSPECTED | No ACL catalog or `has_table_privilege` queries. |
| Function EXECUTE privileges, owners, `SECURITY DEFINER`, and search paths | NOT INSPECTED | No `pg_proc`/ACL catalog queries. |
| Effective `anon`, `authenticated`, `service_role`, and operator privileges | NOT INSPECTED | No real roles or session were inspected. |
| Cross-tenant/branch row access | NOT TESTED | No live synthetic tenant or branch records. |
| Platform/tenant permission separation | NOT TESTED against Supabase | No live identities or policies. |
| Escalation and direct INSERT/UPDATE/DELETE/TRUNCATE | NOT TESTED against Supabase | No direct requests or SQL issued. |

## Stage 4 evidence, explicitly separate

The existing Stage 4 disposable PostgreSQL 17.11 harness and PGlite tests report passing local probes for audit write/update/delete/TRUNCATE protection, direct membership restrictions, system-role protection, permission-helper scoping, tenant/platform separation, and synthetic hosting-like default grants. Stage 4 reports state that hosted default grants were **simulated**, not observed. These results are useful test references but are not Stage 5 catalog validation.

## Required actual checks after pre-flight

Capture read-only catalog output first. Compare actual tables, RLS flags, policies, ACLs, function definitions/owners/search paths, and role inheritance with the exact staged migrations. Then use synthetic least-privilege personas to attempt only approved negative operations and verify expected SQLSTATE/denials. Save sanitized queries and actual output. Stop on any unexpected grant, policy, trigger, function, schema object, or privilege; do not repair by editing 0001/0002 or by applying a guessed correction.