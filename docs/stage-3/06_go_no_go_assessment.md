# 6. Go / No-Go Assessment — Rybel Origin Stage 3

**Decision: NO-GO for any live database as Migration 0002 is currently staged.**
**Conditional GO** for a dedicated *development* project once proposed Migration 0003 (or equivalent fixes folded into 0002 before first application) is approved and the checks in 03 pass on that project.

## Outstanding blockers
| ID | Severity | Blocker | Resolution |
|---|---|---|---|
| S3-01 | Critical | Any signed-in user can write forged platform audit entries and call internal helpers (hosting default function privileges are not revoked from `authenticated`). | Proposed 0003 §S3-01 |
| S3-03 | Critical | `platform_support` can make itself `super_admin` and revoke real super admins. | Proposed 0003 §S3-03 |
| S3-02 | High | Default table privileges give `anon`/`authenticated` TRUNCATE on audit and membership tables (TRUNCATE bypasses RLS and row triggers). | Proposed 0003 §S3-02 |
| S3-04 | High | Last-super-admin protection fails under REPEATABLE READ: two concurrent decommissions left **zero** active super admins. | Proposed 0003 §S3-04 |
| S3-09 | Medium | No migration-tracking path (files are not in the timestamped migrations folder). | Runbook step 2 |
| S3-11 | Medium | No automatic profile row for new sign-ups; live sign-in will not work without it. | Separate approved migration |

Approvals required before execution: (1) approve or amend Proposed 0003; (2) approve a target development project; (3) nominate the bootstrap operator and first super admin.
