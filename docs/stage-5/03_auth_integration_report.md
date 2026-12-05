# Stage 5.3 — Real Supabase Auth Integration Report

**Status: BLOCKED / NOT TESTED.** No confirmed development project, Auth endpoint, or connection is available in this workspace. No user/account was created, authenticated, suspended, revoked, or deleted. No token was issued or inspected.

## Requested Auth matrix

| Persona / behavior | Stage 5 actual result | Stage 4 local evidence (not hosted evidence) |
|---|---|---|
| Anonymous | BLOCKED | Synthetic claim setup only. |
| Authenticated regular user | BLOCKED | Synthetic JWT claims in PGlite tests. |
| Suspended user | BLOCKED | Local membership/lifecycle probes only. |
| Revoked user or membership | BLOCKED | Local terminal-revocation tests only. |
| Pending membership | BLOCKED | Local invitation tests only. |
| Platform support | BLOCKED | Synthetic roles and memberships only. |
| Platform administrator / super administrator | BLOCKED | Synthetic SQL personas only; no bootstrap run. |
| Service-role context | BLOCKED | Hosting-like local role simulation only. |
| `auth.uid()` resolution | BLOCKED | No actual Supabase Auth JWT/session. |
| Actor spoofing and missing identity | BLOCKED | Stage 4 synthetic helper checks do not prove hosted behavior. |
| Profile-on-signup trigger | BLOCKED | Stage 4 local SQL trigger tests only. |

## Evidence boundary

The local environment lacked `VITE_SUPABASE_URL`, publishable/anon key, `SUPABASE_DB_URL`, service-role key, and `DATABASE_URL`. This report contains no credentials. Stage 4's test evidence is retained under `docs/stage-4/`; it must not be presented as a Stage 5 real-Auth pass.

## To resume

After the owner identifies and approves an isolated development project, confirm the Auth provider and account policy, create only dedicated synthetic test identities, use approved secure secret storage, and capture sanitized outcomes for sign-in, `auth.uid()`, profile creation, actor attribution, revocation/suspension, and logout/token invalidation. Do not use real staff or borrower identities. Do not invoke bootstrap without its separate approval.