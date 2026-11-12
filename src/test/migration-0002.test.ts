// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const migration0001 = readFileSync(resolve(process.cwd(), "supabase/staging/Rybel_Origin_Migration_0001_Foundation_Access_Control.sql"), "utf8");
const migration0002 = readFileSync(resolve(process.cwd(), "supabase/staging/Rybel_Origin_Migration_0002_Platform_Access_Control.sql"), "utf8");
const A = "10000000-0000-4000-8000-00000000000a";
const B = "10000000-0000-4000-8000-00000000000b";
const ORG = "20000000-0000-4000-8000-000000000001";
const TENANT_ROLE = "30000000-0000-4000-8000-000000000001";
const SUPER_ROLE = "00000000-0000-4000-8000-000000000201";

const db = new PGlite({ extensions: { pgcrypto } });
async function authenticated(userId: string, sql: string) {
  await db.exec(`select set_config('request.jwt.claim.sub', '${userId}', false); select set_config('request.jwt.claim.role', 'authenticated', false); set role authenticated;`);
  try { return await db.query(sql); }
  finally { await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claim.role', '', false);"); }
}
async function membership(userId: string) {
  const result = await db.query<{ id: string; status: string; joined_at: string | null; revoked_at: string | null; revoked_by: string | null }>(
    `select m.id, m.status, m.joined_at, m.revoked_at, m.revoked_by from public.platform_memberships m join public.platform_roles r on r.id = m.platform_role_id where m.user_id = '${userId}' and r.key = 'super_admin' order by m.created_at desc limit 1`,
  );
  return result.rows[0]!;
}

describe("Migration 0002 platform access control", () => {
  beforeAll(async () => {
    await db.exec("create role anon nologin; create role authenticated nologin; create role service_role nologin; grant usage on schema public to anon, authenticated, service_role;");
    await db.exec("create schema auth; create table auth.users(id uuid primary key, email text);");
    await db.exec("create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;");
    await db.exec("create function auth.role() returns text language sql stable as $$ select nullif(current_setting('request.jwt.claim.role', true), '') $$;");
    await db.exec(migration0001);
    await db.exec(migration0002);
  }, 60_000);
  beforeEach(async () => {
    await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claim.role', '', false);");
    await db.exec("truncate public.platform_audit_logs, public.platform_memberships, public.branch_memberships, public.organisation_memberships, public.role_permissions, public.roles, public.permissions, public.branches, public.organisations, public.users, auth.users cascade;");
    await db.exec(`insert into auth.users(id, email) values ('${A}', 'a@example.test'), ('${B}', 'b@example.test'); insert into public.users(id, full_name) values ('${A}', 'A'), ('${B}', 'B');`);
    await db.exec(`insert into public.organisations(id, name, slug) values ('${ORG}', 'Synthetic lender', 'synthetic'); insert into public.roles(id, organisation_id, key, name) values ('${TENANT_ROLE}', '${ORG}', 'tenant_admin', 'Tenant administrator');`);
  });
  afterAll(async () => { await db.close(); });

  it("seeds exactly the approved system-role permission sets", async () => {
    const result = await db.query<{ role: string; permissions: string }>(`
      select r.key as role, string_agg(p.key, ',' order by p.key) as permissions
      from public.platform_roles r
      join public.platform_role_permissions rp on rp.platform_role_id = r.id
      join public.platform_permissions p on p.id = rp.platform_permission_id
      where r.is_system_role group by r.key order by r.key`);
    expect(result.rows).toEqual([
      { role: "platform_auditor", permissions: "platform.access,platform.audit.read,platform.memberships.read,platform.organisations.read" },
      { role: "platform_support", permissions: "platform.access,platform.memberships.manage,platform.memberships.read,platform.organisations.read" },
      { role: "super_admin", permissions: "platform.access,platform.audit.read,platform.memberships.manage,platform.memberships.read,platform.organisations.read" },
    ]);
  });

  it("protects every seeded system role and its permission mapping", async () => {
    for (const key of ["super_admin", "platform_support", "platform_auditor"]) {
      await expect(db.exec(`update public.platform_roles set name = 'Changed' where key = '${key}'`)).rejects.toThrow(/immutable/);
      await expect(db.exec(`delete from public.platform_roles where key = '${key}'`)).rejects.toThrow(/immutable/);
      await expect(db.exec(`delete from public.platform_role_permissions rp using public.platform_roles r where r.id = rp.platform_role_id and r.key = '${key}'`)).rejects.toThrow(/immutable/);
    }
  });

  it("allows an authenticated user to insert only their own invited membership", async () => {
    await authenticated(A, `insert into public.platform_memberships(user_id, platform_role_id) values ('${A}', '${SUPER_ROLE}')`);
    expect((await membership(A)).status).toBe("invited");
    await expect(authenticated(A, `insert into public.platform_memberships(user_id, platform_role_id, status, joined_at, last_activated_at) values ('${A}', '${SUPER_ROLE}', 'active', now(), now())`)).rejects.toThrow();
    await expect(authenticated(A, `insert into public.platform_memberships(user_id, platform_role_id) values ('${B}', '${SUPER_ROLE}')`)).rejects.toThrow();
  });

  it("restricts direct active creation even for a service operator", async () => {
    await expect(db.exec(`insert into public.platform_memberships(user_id, platform_role_id, status, joined_at, last_activated_at) values ('${A}', '${SUPER_ROLE}', 'active', now(), now())`)).rejects.toThrow(/operator procedures/);
  });

  it("activates through the trusted procedure and synchronizes the compatibility flag", async () => {
    const id = await db.query<{ bootstrap_platform_super_admin: string }>(`select public.bootstrap_platform_super_admin('${A}')`);
    expect(id.rows[0]!.bootstrap_platform_super_admin).toBe((await membership(A)).id);
    const result = await db.query<{ status: string; is_platform_admin: boolean; joined: boolean; activated: boolean }>(
      `select m.status, u.is_platform_admin, m.joined_at is not null as joined, m.last_activated_at is not null as activated from public.platform_memberships m join public.users u on u.id = m.user_id where m.id = '${id.rows[0]!.bootstrap_platform_super_admin}'`,
    );
    expect(result.rows[0]).toEqual({ status: "active", is_platform_admin: true, joined: true, activated: true });
  });

  it("makes revocation terminal and records both revocation fields", async () => {
    await db.exec(`select public.bootstrap_platform_super_admin('${A}'); select public.bootstrap_platform_super_admin('${B}');`);
    const target = await membership(A);
    await db.exec(`select public.revoke_platform_membership('${target.id}', '${B}')`);
    const revoked = await membership(A);
    expect(revoked.status).toBe("revoked");
    expect(revoked.revoked_at).not.toBeNull();
    expect(revoked.revoked_by).toBe(B);
    await expect(db.exec(`select public.activate_platform_membership('${target.id}')`)).rejects.toThrow(/terminally revoked/);
    const flag = await db.query<{ is_platform_admin: boolean }>(`select is_platform_admin from public.users where id = '${A}'`);
    expect(flag.rows[0]!.is_platform_admin).toBe(false);
  });

  it("prohibits authenticated physical deletion", async () => {
    await authenticated(A, `insert into public.platform_memberships(user_id, platform_role_id) values ('${A}', '${SUPER_ROLE}')`);
    await expect(authenticated(A, "delete from public.platform_memberships")).rejects.toThrow(/permission denied|prohibited/);
  });

  it("prevents removing the final active super administrator", async () => {
    await db.exec(`select public.bootstrap_platform_super_admin('${A}')`);
    await expect(db.exec(`select public.decommission_platform_account('${A}', '${A}')`)).rejects.toThrow(/without an active platform super administrator/);
    await db.exec(`select public.bootstrap_platform_super_admin('${B}')`);
    expect((await db.query<{ decommission_platform_account: number }>(`select public.decommission_platform_account('${A}', '${B}')`)).rows[0]!.decommission_platform_account).toBe(1);
    expect((await membership(A)).status).toBe("revoked");
    expect((await membership(B)).status).toBe("active");
  });

  it("serializes super-admin changes with a row lock on platform_roles", () => {
    expect(migration0002).toMatch(/from public\.platform_roles\s+where key = 'super_admin'\s+for update/i);
  });

  it("keeps platform audit logs append-only with a foreign-key-free actor UUID", async () => {
    await db.exec(`select public.bootstrap_platform_super_admin('${A}')`);
    await expect(db.exec("update public.platform_audit_logs set action = 'rewritten'")).rejects.toThrow(/append-only/);
    await expect(db.exec("delete from public.platform_audit_logs")).rejects.toThrow(/append-only/);
    const actor = await db.query<{ data_type: string; is_nullable: string }>(`select data_type, is_nullable from information_schema.columns where table_schema = 'public' and table_name = 'platform_audit_logs' and column_name = 'actor_id'`);
    expect(actor.rows[0]).toEqual({ data_type: "uuid", is_nullable: "YES" });
    const fk = await db.query(`select 1 from information_schema.table_constraints where table_schema = 'public' and table_name = 'platform_audit_logs' and constraint_type = 'FOREIGN KEY'`);
    expect(fk.rows).toHaveLength(0);
  });

  it("evaluates tenant administration independently from platform administration", async () => {
    await db.exec(`select public.bootstrap_platform_super_admin('${A}'); insert into public.organisation_memberships(organisation_id, user_id, role_id, status) values ('${ORG}', '${B}', '${TENANT_ROLE}', 'active'); update public.users set is_platform_admin = true where id = '${B}';`);
    const flags = await db.query<{ id: string; is_platform_admin: boolean }>("select id, is_platform_admin from public.users order by id");
    expect(flags.rows).toEqual([{ id: A, is_platform_admin: true }, { id: B, is_platform_admin: false }]);
    const scopes = await db.query<{ platform_a: boolean; platform_b: boolean; tenant_a: boolean; tenant_b: boolean }>(
      `select public.has_platform_permission('${A}', 'platform.access') as platform_a, public.has_platform_permission('${B}', 'platform.access') as platform_b, public.is_active_organisation_member('${A}', '${ORG}') as tenant_a, public.is_active_organisation_member('${B}', '${ORG}') as tenant_b`,
    );
    expect(scopes.rows[0]).toEqual({ platform_a: true, platform_b: false, tenant_a: false, tenant_b: true });
  });
});
