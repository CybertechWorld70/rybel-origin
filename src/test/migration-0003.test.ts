// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const migration0001 = readFileSync(
  resolve(
    process.cwd(),
    "supabase/staging/Rybel_Origin_Migration_0001_Foundation_Access_Control.sql",
  ),
  "utf8",
);
const migration0002 = readFileSync(
  resolve(
    process.cwd(),
    "supabase/staging/Rybel_Origin_Migration_0002_Platform_Access_Control.sql",
  ),
  "utf8",
);
const migration0003 = readFileSync(
  resolve(process.cwd(), "supabase/staging/Rybel_Origin_Migration_0003_Security_Hardening.sql"),
  "utf8",
);

const A = "10000000-0000-4000-8000-00000000000a";
const B = "10000000-0000-4000-8000-00000000000b";
const SUPPORT = "10000000-0000-4000-8000-00000000000c";
const PLAIN = "10000000-0000-4000-8000-00000000000d";
const ORG = "20000000-0000-4000-8000-000000000001";
const TENANT_ROLE = "30000000-0000-4000-8000-000000000001";
const SUPER_ROLE = "00000000-0000-4000-8000-000000000201";
const SUPPORT_ROLE = "00000000-0000-4000-8000-000000000202";
const AUDITOR_ROLE = "00000000-0000-4000-8000-000000000203";

const db = new PGlite({ extensions: { pgcrypto } });

async function asUser(userId: string, sql: string) {
  await db.exec(
    `select set_config('request.jwt.claim.sub', '${userId}', false); select set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;`,
  );
  try {
    return await db.query(sql);
  } finally {
    await db.exec(
      "reset role; select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claim.role', '', false);",
    );
  }
}

async function membership(userId: string, roleKey = "super_admin") {
  const result = await db.query<{
    id: string;
    status: string;
    revoked_by: string | null;
    revoked_by_operator: string | null;
  }>(
    `select m.id, m.status, m.revoked_by, m.revoked_by_operator
     from public.platform_memberships m
     join public.platform_roles r on r.id = m.platform_role_id
     where m.user_id = '${userId}' and r.key = '${roleKey}'
     order by m.created_at desc limit 1`,
  );
  return result.rows[0]!;
}

async function makeActive(userId: string, roleKey: string) {
  await db.exec(
    `select public.activate_platform_membership(public.invite_platform_membership('${userId}', '${roleKey}'));`,
  );
  return membership(userId, roleKey);
}

async function auditCount() {
  const result = await db.query<{ count: number }>(
    "select count(*)::int as count from public.platform_audit_logs",
  );
  return result.rows[0]!.count;
}

describe("Migration 0003 security hardening", () => {
  beforeAll(async () => {
    await db.exec(
      "create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; grant usage on schema public to anon, authenticated, service_role;",
    );
    await db.exec(
      "alter default privileges in schema public grant all on tables to anon, authenticated, service_role; alter default privileges in schema public grant all on functions to anon, authenticated, service_role;",
    );
    await db.exec(
      "create schema auth; grant usage on schema auth to anon, authenticated, service_role; create table auth.users(id uuid primary key, email text, phone text, raw_user_meta_data jsonb default '{}'::jsonb);",
    );
    await db.exec(
      "create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;",
    );
    await db.exec(
      "create function auth.role() returns text language sql stable as $$ select nullif(current_setting('request.jwt.claim.role', true), '') $$;",
    );
    await db.exec(migration0001);
    await db.exec(migration0002);
    await db.exec(migration0003);
  }, 60_000);

  beforeEach(async () => {
    await db.exec(
      "reset role; select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claim.role', '', false); set session_replication_role = replica;",
    );
    await db.exec(
      "delete from public.platform_audit_logs; delete from public.platform_memberships; delete from public.branch_memberships; delete from public.organisation_memberships; delete from public.role_permissions; delete from public.roles; delete from public.permissions; delete from public.branches; delete from public.organisations; delete from public.users; delete from auth.users;",
    );
    await db.exec("set session_replication_role = origin;");
    await db.exec(
      `insert into auth.users(id, email) values ('${A}', 'a@example.test'), ('${B}', 'b@example.test'), ('${SUPPORT}', 'support@example.test'), ('${PLAIN}', 'plain@example.test');`,
    );
    await db.exec(
      `insert into public.organisations(id, name, slug) values ('${ORG}', 'Synthetic lender', 'synthetic'); insert into public.roles(id, organisation_id, key, name) values ('${TENANT_ROLE}', '${ORG}', 'tenant_admin', 'Tenant administrator');`,
    );
  });

  afterAll(async () => {
    await db.close();
  });

  it("removes hosting default privileges and every pending self-assignment path", async () => {
    for (const roleId of [SUPER_ROLE, SUPPORT_ROLE, AUDITOR_ROLE]) {
      await expect(
        asUser(
          PLAIN,
          `insert into public.platform_memberships(user_id, platform_role_id) values ('${PLAIN}', '${roleId}')`,
        ),
      ).rejects.toThrow(/permission denied|trusted procedures/);
    }
    const privileges = await db.query<{
      insert_allowed: boolean;
      audit_function_allowed: boolean;
      lock_function_allowed: boolean;
    }>(`
      select has_table_privilege('authenticated', 'public.platform_memberships', 'insert') as insert_allowed,
             has_function_privilege('authenticated', 'public.write_platform_audit(text,uuid,uuid,jsonb,uuid)', 'execute') as audit_function_allowed,
             has_function_privilege('authenticated', 'public.lock_super_admin_role()', 'execute') as lock_function_allowed`);
    expect(privileges.rows[0]).toEqual({
      insert_allowed: false,
      audit_function_allowed: false,
      lock_function_allowed: false,
    });
  });

  it("blocks forged audit writes, updates, single and bulk deletes, and truncate", async () => {
    await db.exec(`select public.bootstrap_platform_super_admin('${A}');`);
    await expect(
      asUser(PLAIN, `select public.write_platform_audit('forged', null, '${PLAIN}', '{}'::jsonb)`),
    ).rejects.toThrow(/permission denied/);
    await expect(
      asUser(
        PLAIN,
        "insert into public.platform_audit_logs(action, subject_type) values ('forged', 'platform_membership')",
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      asUser(PLAIN, "update public.platform_audit_logs set action = 'rewritten'"),
    ).rejects.toThrow(/permission denied|append-only/);
    await expect(
      asUser(PLAIN, "delete from public.platform_audit_logs where actor_id is null"),
    ).rejects.toThrow(/permission denied|append-only/);
    await expect(asUser(PLAIN, "delete from public.platform_audit_logs")).rejects.toThrow(
      /permission denied|append-only/,
    );
    await expect(asUser(PLAIN, "truncate public.platform_audit_logs")).rejects.toThrow(
      /permission denied|prohibited/,
    );
    await expect(
      db.exec("update public.platform_audit_logs set action = 'rewritten'"),
    ).rejects.toThrow(/append-only/);
    await expect(db.exec("delete from public.platform_audit_logs")).rejects.toThrow(/append-only/);
    await expect(db.exec("truncate public.platform_audit_logs")).rejects.toThrow(/prohibited/);
    expect(await auditCount()).toBe(2);
  });

  it("prevents support from promoting itself or changing, suspending, revoking and deleting a super admin", async () => {
    await db.exec(`select public.bootstrap_platform_super_admin('${A}');`);
    await makeActive(SUPPORT, "platform_support");
    const superMembership = await membership(A);
    await expect(
      asUser(SUPPORT, `select public.invite_platform_membership('${SUPPORT}', 'super_admin')`),
    ).rejects.toThrow(/super administrator|service operator/);
    await expect(
      asUser(
        SUPPORT,
        `select public.change_platform_membership_role('${superMembership.id}', 'platform_support')`,
      ),
    ).rejects.toThrow(/super administrator|service operator/);
    await expect(
      asUser(SUPPORT, `select public.suspend_platform_membership('${superMembership.id}')`),
    ).rejects.toThrow(/super administrator|service operator/);
    await expect(
      asUser(SUPPORT, `select public.revoke_platform_membership('${superMembership.id}')`),
    ).rejects.toThrow(/super administrator|service operator/);
    await expect(
      asUser(SUPPORT, `delete from public.platform_memberships where id = '${superMembership.id}'`),
    ).rejects.toThrow(/permission denied|prohibited|super administrator/);
    expect((await membership(A)).status).toBe("active");
    expect((await membership(SUPPORT, "platform_support")).status).toBe("active");
  });

  it("denies unprivileged invitation RPCs even for non-super roles", async () => {
    for (const roleKey of ["platform_support", "platform_auditor"]) {
      await expect(
        asUser(PLAIN, `select public.invite_platform_membership('${PLAIN}', '${roleKey}')`),
      ).rejects.toThrow(/platform.memberships.manage is required/);
    }
    const rows = await db.query<{ count: number }>(
      "select count(*)::int as count from public.platform_memberships",
    );
    expect(rows.rows[0]!.count).toBe(0);
  });

  it("requires trusted procedures for direct active creation and operator updates", async () => {
    await expect(
      db.exec(
        `insert into public.platform_memberships(user_id, platform_role_id, status, joined_at, last_activated_at) values ('${A}', '${SUPER_ROLE}', 'active', now(), now())`,
      ),
    ).rejects.toThrow(/trusted procedures/);
    await db.exec(`select public.bootstrap_platform_super_admin('${A}');`);
    const target = await membership(A);
    await expect(
      db.exec(
        `update public.platform_memberships set status = 'suspended' where id = '${target.id}'`,
      ),
    ).rejects.toThrow(/trusted procedures/);
  });

  it("uses only verified database-session identity for direct operator attribution", async () => {
    await db.exec(`select public.bootstrap_platform_super_admin('${A}');`);
    const supportMembership = await makeActive(SUPPORT, "platform_support");
    await db.exec(`select public.revoke_platform_membership('${supportMembership.id}', '${A}')`);
    const revoked = await membership(SUPPORT, "platform_support");
    expect(revoked.status).toBe("revoked");
    expect(revoked.revoked_by).toBeNull();
    expect(revoked.revoked_by_operator).toBeTruthy();
    expect(revoked.revoked_by_operator).not.toBe(A);
    const audit = await db.query<{
      actor_id: string | null;
      metadata: { actor_source: string; operator_identity: string };
    }>(
      `select actor_id, metadata from public.platform_audit_logs where action = 'platform_membership.revoked' order by occurred_at desc limit 1`,
    );
    expect(audit.rows[0]!.actor_id).toBeNull();
    expect(audit.rows[0]!.metadata.actor_source).toBe("database_session");
    expect(audit.rows[0]!.metadata.operator_identity).toBe(revoked.revoked_by_operator);
  });

  it("rejects a spoofed actor id for an authenticated lifecycle caller", async () => {
    await db.exec(`select public.bootstrap_platform_super_admin('${A}');`);
    const supportMembership = await makeActive(SUPPORT, "platform_support");
    await expect(
      asUser(A, `select public.revoke_platform_membership('${supportMembership.id}', '${B}')`),
    ).rejects.toThrow(/cannot differ/);
    await asUser(A, `select public.revoke_platform_membership('${supportMembership.id}', '${A}')`);
    const revoked = await membership(SUPPORT, "platform_support");
    expect(revoked.revoked_by).toBe(A);
    expect(revoked.revoked_by_operator).toBeNull();
  });

  it("prevents cross-user platform and tenant permission enumeration", async () => {
    await db.exec(
      `select public.bootstrap_platform_super_admin('${A}'); insert into public.organisation_memberships(organisation_id, user_id, role_id, status) values ('${ORG}', '${B}', '${TENANT_ROLE}', 'active');`,
    );
    const result = await asUser(
      PLAIN,
      `select public.has_platform_permission('${A}', 'platform.access') as other_platform, public.has_platform_permission('${PLAIN}', 'platform.access') as own_platform, public.is_active_organisation_member('${B}', '${ORG}') as other_tenant`,
    );
    expect(result.rows[0]).toEqual({
      other_platform: false,
      own_platform: false,
      other_tenant: false,
    });
    const own = await asUser(
      B,
      `select public.is_active_organisation_member('${B}', '${ORG}') as own_tenant`,
    );
    expect(own.rows[0]).toEqual({ own_tenant: true });
  });

  it("keeps tenant administration, platform administration and the compatibility flag independent", async () => {
    await db.exec(
      `select public.bootstrap_platform_super_admin('${A}'); insert into public.organisation_memberships(organisation_id, user_id, role_id, status) values ('${ORG}', '${B}', '${TENANT_ROLE}', 'active');`,
    );
    await db.exec(
      `set session_replication_role = replica; update public.users set is_platform_admin = true where id = '${B}'; set session_replication_role = origin;`,
    );
    const scopes = await db.query<{
      platform_a: boolean;
      platform_b: boolean;
      tenant_a: boolean;
      tenant_b: boolean;
    }>(
      `select public.has_platform_permission('${A}', 'platform.access') as platform_a,
              public.has_platform_permission('${B}', 'platform.access') as platform_b,
              public.is_active_organisation_member('${A}', '${ORG}') as tenant_a,
              public.is_active_organisation_member('${B}', '${ORG}') as tenant_b`,
    );
    expect(scopes.rows[0]).toEqual({
      platform_a: true,
      platform_b: false,
      tenant_a: false,
      tenant_b: true,
    });
  });

  it("makes bootstrap first-time-only and replay-safe without duplicate audit rows", async () => {
    await db.exec(`select public.bootstrap_platform_super_admin('${A}');`);
    const before = await auditCount();
    await db.exec(`select public.bootstrap_platform_super_admin('${A}');`);
    expect(await auditCount()).toBe(before);
    await expect(db.exec(`select public.bootstrap_platform_super_admin('${B}')`)).rejects.toThrow(
      /already bootstrapped/,
    );
  });

  it("allows a second super through invitation and makes revocation terminal", async () => {
    await db.exec(`select public.bootstrap_platform_super_admin('${A}');`);
    await makeActive(B, "super_admin");
    const target = await membership(A);
    await asUser(B, `select public.revoke_platform_membership('${target.id}', '${B}')`);
    expect((await membership(A)).status).toBe("revoked");
    await expect(
      db.exec(`select public.activate_platform_membership('${target.id}')`),
    ).rejects.toThrow(/terminally revoked/);
    const flag = await db.query<{ is_platform_admin: boolean }>(
      `select is_platform_admin from public.users where id = '${A}'`,
    );
    expect(flag.rows[0]!.is_platform_admin).toBe(false);
  });

  it("audits demotion and protects the final super administrator", async () => {
    await db.exec(`select public.bootstrap_platform_super_admin('${A}');`);
    const finalSuper = await membership(A);
    await expect(
      db.exec(
        `select public.change_platform_membership_role('${finalSuper.id}', 'platform_support')`,
      ),
    ).rejects.toThrow(/without an active platform super administrator/);
    await makeActive(B, "super_admin");
    await db.exec(
      `select public.change_platform_membership_role('${finalSuper.id}', 'platform_support')`,
    );
    expect((await membership(A, "platform_support")).status).toBe("active");
    const audit = await db.query<{ action: string }>(
      `select action from public.platform_audit_logs where subject_id = '${finalSuper.id}' and action = 'platform_membership.role_changed'`,
    );
    expect(audit.rows).toHaveLength(1);
  });

  it("keeps system role definitions and exact permission mappings immutable", async () => {
    for (const key of ["super_admin", "platform_support", "platform_auditor"]) {
      await expect(
        db.exec(`update public.platform_roles set name = 'Changed' where key = '${key}'`),
      ).rejects.toThrow(/immutable/);
      await expect(
        db.exec(`delete from public.platform_roles where key = '${key}'`),
      ).rejects.toThrow(/immutable/);
      await expect(
        db.exec(
          `delete from public.platform_role_permissions rp using public.platform_roles r where r.id = rp.platform_role_id and r.key = '${key}'`,
        ),
      ).rejects.toThrow(/immutable/);
    }
    const mappings = await db.query<{ count: number }>(
      "select count(*)::int as count from public.platform_role_permissions",
    );
    expect(mappings.rows[0]!.count).toBe(13);
  });

  it("creates a bounded profile from optional metadata and no access memberships", async () => {
    const userId = "10000000-0000-4000-8000-0000000000f1";
    const longName = " X".repeat(150);
    await db.exec(
      `insert into auth.users(id, email, phone, raw_user_meta_data) values ('${userId}', 'new@example.test', '', '{"full_name": "${longName}", "phone": " 08000000000 ", "avatar_url": " https://example.test/avatar ", "is_platform_admin": true, "role": "super_admin", "organisation_id": "${ORG}"}'::jsonb);`,
    );
    const profile = await db.query<{
      full_name: string;
      phone: string;
      email_display: string;
      avatar_url: string;
      is_platform_admin: boolean;
    }>(
      `select full_name, phone, email_display, avatar_url, is_platform_admin from public.users where id = '${userId}'`,
    );
    expect(profile.rows[0]!.full_name).toHaveLength(200);
    expect(profile.rows[0]!.phone).toBe("08000000000");
    expect(profile.rows[0]!.email_display).toBe("new@example.test");
    expect(profile.rows[0]!.avatar_url).toBe("https://example.test/avatar");
    expect(profile.rows[0]!.is_platform_admin).toBe(false);
    const access = await db.query<{ platform_rows: number; tenant_rows: number }>(
      `select (select count(*)::int from public.platform_memberships where user_id = '${userId}') as platform_rows, (select count(*)::int from public.organisation_memberships where user_id = '${userId}') as tenant_rows`,
    );
    expect(access.rows[0]).toEqual({ platform_rows: 0, tenant_rows: 0 });
  });

  it("handles malformed optional metadata and repeated auth insert triggers without duplicates", async () => {
    const userId = "10000000-0000-4000-8000-0000000000f2";
    await db.exec(
      `insert into auth.users(id, email, raw_user_meta_data) values ('${userId}', 'first@example.test', '[]'::jsonb);`,
    );
    await db.exec(
      `insert into auth.users(id, email, raw_user_meta_data) values ('${userId}', 'second@example.test', '{"full_name":"Replacement"}'::jsonb) on conflict (id) do update set email = excluded.email;`,
    );
    const profiles = await db.query<{ count: number; full_name: string | null }>(
      `select count(*)::int as count, max(full_name) as full_name from public.users where id = '${userId}'`,
    );
    expect(profiles.rows[0]).toEqual({ count: 1, full_name: null });
  });

  it("rolls back both auth identity and profile when a signup trigger fails", async () => {
    const userId = "10000000-0000-4000-8000-0000000000f3";
    await db.exec(
      `create or replace function public.test_signup_failure() returns trigger language plpgsql as $$ begin raise exception 'synthetic signup failure'; end; $$; create trigger test_signup_failure after insert on auth.users for each row execute function public.test_signup_failure();`,
    );
    await expect(
      db.exec(`insert into auth.users(id, email) values ('${userId}', 'failure@example.test')`),
    ).rejects.toThrow(/synthetic signup failure/);
    await db.exec(
      "drop trigger test_signup_failure on auth.users; drop function public.test_signup_failure();",
    );
    const rows = await db.query<{ auth_rows: number; profile_rows: number }>(
      `select (select count(*)::int from auth.users where id = '${userId}') as auth_rows, (select count(*)::int from public.users where id = '${userId}') as profile_rows`,
    );
    expect(rows.rows[0]).toEqual({ auth_rows: 0, profile_rows: 0 });
  });
});
