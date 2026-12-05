# Stage 5.7 — Application and API Integration Report

**Status: BLOCKED for hosted end-to-end validation.** No actual Supabase project or authenticated session is configured, so no live application/database flow or direct protected API request was exercised.

| Flow | Stage 5 result | What remains to verify |
|---|---|---|
| Login/logout and session invalidation | BLOCKED | Real Auth sign-in, logout, token expiry, and revocation behavior. |
| Profile creation | BLOCKED | Hosted Auth signup trigger and resulting `public.users` row. |
| Tenant selection | BLOCKED | Membership loading and isolation with real organizations. |
| Branch selection | BLOCKED | Branch memberships and branch-specific permissions. |
| Platform access | BLOCKED | Actual platform membership and policy checks without tenant implication. |
| Suspended/revoked access | BLOCKED | Actual request denial after lifecycle changes. |
| Unauthorized routes | LOCAL TEST ONLY | One route-matching regression exists; it does not establish backend authorization. |
| Protected APIs called directly | NOT TESTED | No target endpoint or credentials; frontend route guards are not accepted as a security boundary. |

Stage 4 access tests use synthetic personas and evaluate platform, tenant, and branch scopes separately. They do not authenticate to hosted Supabase. Before Stage 5 can pass, repeat the complete workflow with dedicated synthetic accounts and directly call protected APIs while bypassing frontend controls. Record actual responses and verify that database RLS/functions—not the UI—enforce authorization.