# 3. Security & Authorization Validation Report

Method: static review of all four SQL files **plus** execution in a disposable PostgreSQL 17 instance inside the sandbox (`/tmp`, destroyed after use) that imitates the hosting platform's roles and *default privileges*. No live project was touched. Operator **script files were not executed**; only the underlying database functions were exercised. Harness: `evidence/run_sandbox_review.sh`; raw output in `evidence/`.

## Probe results (actual output)
| Probe | 0002 as staged | With proposed 0003 |
|---|---|---|
| P1 Plain user writes audit row | **Succeeded** (forged row stored) | Denied |
| P2 Support → self-promote to super_admin | **Succeeded** | Denied |
| P3 Support revokes a super_admin | **Succeeded** | Denied |
| P4 User asks about another user's platform permission | **Answered `t`** | `f` |
| P5 User self-invites as super_admin | Invited row created | Denied |
| P6 User TRUNCATEs audit log | **All rows deleted** | Denied |
| P7 Anonymous reads memberships | 0 rows (RLS) | Permission denied |
| P8 Concurrent mutual decommission, READ COMMITTED | 1 blocked, 1 super remains ✅ | Same ✅ |
| P8 Same, REPEATABLE READ | **0 super admins left** | Both refused, 2 remain |
| P9 Bootstrap 2nd user while a super exists | Allowed | Refused |
| P10 Bootstrap replay adds audit rows | 2 duplicate rows | 0 |
| P11 Tenant admin gets platform access | No ✅ | No ✅ |

## Findings
| ID | Sev | Finding | Impact | Resolution |
|---|---|---|---|---|
| S3-01 | Critical | `revoke … from public, anon` leaves direct `authenticated` EXECUTE granted by hosting default privileges on `write_platform_audit`, `lock_super_admin_role`, `assert_super_admin_remains`, trigger functions, etc. | Audit forgery; lock-holding nuisance; audit trail untrustworthy. | Revoke from `authenticated` explicitly (0003 §S3-01). |
| S3-02 | High | Same default privileges grant INSERT/UPDATE/DELETE/**TRUNCATE** on all 13 tables to `anon`/`authenticated`. RLS blocks row ops but not TRUNCATE. `service_role` also has TRUNCATE. | Audit and membership wipe by any SQL path running as those roles. | Revoke all, re-grant intended; statement-level TRUNCATE block (0003 §S3-02). |
| S3-03 | Critical | `platform.memberships.manage` (held by `platform_support`) covers any role key including `super_admin`. | Full privilege escalation and hostile takeover. | Trigger requiring an active super admin or service operator for any super_admin row change (0003 §S3-03). |
| S3-04 | High | Row lock serialises, but the follow-up check uses the transaction snapshot under REPEATABLE READ. | Platform lockout. | Refuse non-READ COMMITTED for super-admin changes (0003 §S3-04). |
| S3-05 | Medium | Helpers accept any `_user_id` and are callable by any signed-in user. | Enumeration of who holds which platform/tenant permission. | Restrict to caller (0003 §S3-05). |
| S3-06 | Medium | Bootstrap is not first-time-only; replays write duplicate audit events; can silently reinstate. | Operator mistake creates extra super admins. | 0003 §S3-06. |
| S3-07 | Medium | Self-invite policy lets users create invited rows for any role. | Invitation spam / social engineering; blocked for super_admin by S3-03 fix. | Accept as approved Stage 2 rule, or remove policy. |
| S3-08 | Medium | Operator-path actor (`_actor_id`) is self-asserted; bootstrap records null actor. | Weak attribution for operator actions. | Record `session_user` and an operator ticket ref in metadata. |
| S3-10 | Medium | `platform_memberships.user_id` RESTRICT blocks deleting the auth user (cascades from `auth.users`). | Dashboard user deletion errors. | Intended; decommission first, documented in runbook. |
| S3-12 | Low | 7 policy names exceed 63 chars and are truncated. | Cosmetic; drop-by-name scripts may miss. | Shorten in a future migration. |
| S3-13 | Low | Lifecycle CHECK has redundant `status <> 'active'`; procedure flag stays on for remainder of the transaction. | None found exploitable (still requires manage permission). | Tidy later. |

## Confirmed correct
Platform and tenant scopes are evaluated by separate functions; `is_platform_admin` is never read for authorization and is forced by trigger to mirror active memberships; system roles and their permission maps are immutable; revocation is terminal; physical deletion is blocked for non-operators; audit `actor_id` has no foreign key; tenant admins gain no platform access (P11).
