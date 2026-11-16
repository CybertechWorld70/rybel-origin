# 4. Deployment Runbook (for a future, approved development project)

**Do not run any step until 06 blockers are cleared and written approval is recorded.**

1. **Approve** Proposed 0003 (or fold its fixes into 0002 before first use — 0002 has never run anywhere live, so amending it is allowed by policy; 0001 must stay untouched).
2. **Stage for tracking:** copy 0001, 0002, 0003 into the migrations folder with ascending timestamps, unchanged in content. Record SHA-256 of each.
3. **Snapshot:** take a database backup / point-in-time marker on the target project.
4. **Pre-flight:** confirm prerequisites (02). Confirm `select count(*) from information_schema.tables where table_schema='public'` is 0.
5. **Apply 0001.** Verify 8 tables, RLS enabled on all.
6. **Apply 0002.** Verify: 5 platform tables; 3 system roles; 5 permissions; 13 role-permission rows.
7. **Apply 0003.** Verify: `select has_function_privilege('authenticated','public.write_platform_audit(text,uuid,uuid,jsonb,uuid)','execute')` = false; same check for TRUNCATE on audit table = false.
8. **Run harness checks** (P1–P11 equivalents) against the dev project using test users only.
9. **First super admin signs up** in the app; operator copies their user id.
10. **Bootstrap** (trusted operator, direct DB connection, READ COMMITTED default):
    `psql "$DATABASE_URL" -v target_user_id=<uuid> -f supabase/staging/bootstrap_platform_super_admin.sql`
11. **Verify:** exactly one active super_admin; two audit rows (`invited`, `activated`); `users.is_platform_admin` = true for that user only.
12. **Connect app** to the project (publishable key only in browser code), then re-run the admin browser checks and **save screenshots** as evidence.
