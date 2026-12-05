# Stage 5.1 — Development Environment Pre-flight

**Observed:** 2026-12-05 10:49:36 UTC  
**Status:** BLOCKED — environment identity cannot be positively confirmed.  
**Evidence:** [`evidence/preflight-snapshot.txt`](evidence/preflight-snapshot.txt)

## Findings

| Check | Result | Basis / limitation |
|---|---|---|
| Dedicated development project identity | BLOCKED | No project reference or region is configured in the repository or runtime. The Stage 4 plan likewise records that no target was identified. |
| Environment type and isolation | UNVERIFIED | Without a target reference and owner confirmation, development-versus-production isolation cannot be established. |
| Database connection | NOT ATTEMPTED | No database URL/connection is configured. No connection attempt was made. |
| PostgreSQL version | UNVERIFIED | No server was queried. |
| Supabase Auth (`auth.users`, `auth.uid()`, `auth.role()`) | UNVERIFIED | No Auth service or database was queried. |
| Existing schema, tables, functions, triggers, policies, roles, and grants | UNVERIFIED | No catalog queries were run. |
| Migration history | UNVERIFIED | No database migration history was read. |
| Clean database state / existing data | UNVERIFIED | No database inspection was performed; no claim that the target is clean is made. |
| Backup or point-in-time marker | UNVERIFIED | No target exists in this workspace to inspect. |
| Supabase runtime variables | ABSENT | `VITE_SUPABASE_URL`, publishable/anon key, `SUPABASE_DB_URL`, service-role key, and `DATABASE_URL` were checked for presence; all were absent. Values were not printed. |
| Active migration directory | ABSENT | `supabase/migrations/` is not present. Existing SQL is staged under `supabase/staging/`. |

## Stop decision

The brief requires stopping when the target cannot be positively confirmed as isolated development. Accordingly, no database connection, migration, SQL probe, Auth operation, bootstrap, or operator procedure was attempted. The local Vitest run and repository checks are not substitutes for this pre-flight.

## Required setup before resuming

1. Identify and approve a dedicated development project reference and region; confirm it is isolated from production and contains synthetic identities/data only.
2. Name the project owner and trusted operator, and provide separate written authorization for applying the exact reviewed migration artifacts. Approval of a database target does not authorize either operator script.
3. Configure the minimum required credentials through the project's approved secret mechanism; do not send keys in chat, commit them, or place them in evidence logs. Keep service credentials server-side.
4. Record the approved project reference and region in the run record without recording secrets.
5. Before any migration, run read-only checks for PostgreSQL 13+ (17 preferred), Auth objects, `pgcrypto`, required database roles, existing Rybel objects/policies/triggers, current grants, migration history, existing data, and a recoverable backup/PITR marker.
6. Stop and request review if the target is not clean, contains unexpected objects/data, or has migration history that conflicts with versions `20261117000001`–`20261117000003`.
7. Obtain explicit approval of the staged Migration 0003 and the execution sequence. Run one complete transaction per migration only through the approved migration workflow; never apply the Stage 3 draft or both canonical and timestamped copies.
8. Create synthetic Auth personas only after the project is confirmed and the test matrix and cleanup/recovery process are approved.

No step above authorizes production work, deployment, or publication.