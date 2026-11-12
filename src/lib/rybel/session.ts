import { useSyncExternalStore } from "react";
import { getSupabaseClient, type RybelSupabaseClient } from "@/lib/supabase/client";
import { defaultContext, type Context } from "./access";
import { personas } from "./data";
import type { Organisation, Branch, Persona, PlatformMembership, RoleKey } from "./types";

export interface Session { source: "demo" | "live"; personaId: string; ctx: Context; mfa: "not_configured" }
const KEY = "rybel.demo.session";
const roleKeys: RoleKey[] = ["applicant", "group_representative", "group_member", "loan_officer", "manager", "tenant_admin"];
const emptyContext: Context = { organisationId: null, branchId: null };

let demoCache: { raw: string | null; val: Session | null } = { raw: null, val: null };
let liveSession: Session | null = null;
let livePersona: Persona | null = null;
let readyPromise: Promise<void> | null = null;
const subscribers = new Set<() => void>();

function notify() { subscribers.forEach((listener) => listener()); }
function readDemo(): Session | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem(KEY);
  if (raw !== demoCache.raw) {
    try {
      const parsed = raw ? JSON.parse(raw) as Partial<Session> : null;
      demoCache = { raw, val: parsed?.personaId && parsed.ctx ? { source: "demo", personaId: parsed.personaId, ctx: parsed.ctx, mfa: "not_configured" } : null };
    } catch { demoCache = { raw, val: null }; }
  }
  return demoCache.val;
}
function read(): Session | null { return liveSession ?? readDemo(); }
function writeDemo(session: Session | null) {
  if (session) localStorage.setItem(KEY, JSON.stringify(session));
  else localStorage.removeItem(KEY);
  notify();
}
function writeLive(persona: Persona | null) {
  livePersona = persona;
  liveSession = persona ? { source: "live", personaId: persona.id, ctx: defaultContext(persona), mfa: "not_configured" } : null;
  notify();
}

function asRoleKey(key: string | undefined): RoleKey | null {
  return roleKeys.includes(key as RoleKey) ? key as RoleKey : null;
}
function check<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  if (result.data === null) throw new Error("Required access data was not returned.");
  return result.data;
}

/** Loads each scope independently. RLS remains the enforcement boundary on every query. */
async function loadLivePersona(client: RybelSupabaseClient, userId: string): Promise<Persona> {
  const [profileResult, orgResult, branchResult, platformResult, organisationsResult, branchesResult] = await Promise.all([
    client.from("users").select("id, full_name, email_display, is_platform_admin").eq("id", userId).single(),
    client.from("organisation_memberships").select("organisation_id, role_id, status").eq("user_id", userId),
    client.from("branch_memberships").select("organisation_id, organisation_membership_id, branch_id, role_id, status"),
    client.from("platform_memberships").select("id, platform_role_id, status").eq("user_id", userId),
    client.from("organisations").select("id, name, slug, status, default_currency"),
    client.from("branches").select("id, organisation_id, name, code, status"),
  ]);
  const profile = check(profileResult);
  const orgRows = check(orgResult);
  const branchRows = check(branchResult);
  const platformRows = check(platformResult);
  const organisationRows = check(organisationsResult);
  const branchDefinitions = check(branchesResult);

  const tenantRoleIds = [...new Set([...orgRows, ...branchRows].map((m) => m.role_id))];
  const platformRoleIds = [...new Set(platformRows.map((m) => m.platform_role_id))];
  const tenantRoles = new Map<string, string>();
  const platformRoles = new Map<string, string>();
  const tenantPermissions = new Map<string, string[]>();
  const platformPermissions = new Map<string, string[]>();

  if (tenantRoleIds.length) {
    const [rolesResult, mappingsResult, permissionsResult] = await Promise.all([
      client.from("roles").select("id, key").in("id", tenantRoleIds),
      client.from("role_permissions").select("role_id, permission_id").in("role_id", tenantRoleIds),
      client.from("permissions").select("id, key"),
    ]);
    check(rolesResult).forEach((r) => tenantRoles.set(r.id, r.key));
    const permissionKeys = new Map(check(permissionsResult).map((p) => [p.id, p.key]));
    check(mappingsResult).forEach((mapping) => {
      const key = permissionKeys.get(mapping.permission_id);
      if (key) tenantPermissions.set(mapping.role_id, [...(tenantPermissions.get(mapping.role_id) ?? []), key]);
    });
  }
  if (platformRoleIds.length) {
    const [rolesResult, mappingsResult, permissionsResult] = await Promise.all([
      client.from("platform_roles").select("id, key").in("id", platformRoleIds),
      client.from("platform_role_permissions").select("platform_role_id, platform_permission_id").in("platform_role_id", platformRoleIds),
      client.from("platform_permissions").select("id, key"),
    ]);
    check(rolesResult).forEach((r) => platformRoles.set(r.id, r.key));
    const permissionKeys = new Map(check(permissionsResult).map((p) => [p.id, p.key]));
    check(mappingsResult).forEach((mapping) => {
      const key = permissionKeys.get(mapping.platform_permission_id);
      if (key) platformPermissions.set(mapping.platform_role_id, [...(platformPermissions.get(mapping.platform_role_id) ?? []), key]);
    });
  }

  const platformMemberships: PlatformMembership[] = platformRows.map((m) => ({
    id: m.id,
    role: platformRoles.get(m.platform_role_id) ?? "unknown",
    status: m.status,
    permissions: platformPermissions.get(m.platform_role_id) ?? [],
  }));
  const organisations: Organisation[] = organisationRows.map((o) => ({
    ...o,
    default_currency: o.default_currency,
    locale: o.default_currency === "KES" ? "en-KE" : "en-NG",
  }));
  const branchList: Branch[] = branchDefinitions;
  const orgMembershipIds = new Set(orgRows.filter((m) => m.status === "active").map((m) => `${m.organisation_id}:${m.role_id}`));
  const orgMemberships = orgRows.flatMap((m) => {
    const role = asRoleKey(tenantRoles.get(m.role_id));
    return role ? [{ organisation_id: m.organisation_id, role, status: m.status, permissions: tenantPermissions.get(m.role_id) ?? [] }] : [];
  });
  const branchMemberships = branchRows.flatMap((m) => {
    const role = asRoleKey(tenantRoles.get(m.role_id));
    // Do not attach a branch row whose parent organisation membership is unavailable.
    if (!role || !orgRows.some((om) => om.organisation_id === m.organisation_id && om.status === "active")) return [];
    return [{ organisation_id: m.organisation_id, branch_id: m.branch_id, role, status: m.status, permissions: tenantPermissions.get(m.role_id) ?? [] }];
  });
  void orgMembershipIds;
  const activePlatform = platformMemberships.some((m) => m.status === "active");
  return {
    id: profile.id,
    full_name: profile.full_name ?? "Rybel user",
    email: profile.email_display ?? "",
    title: activePlatform ? "Platform member" : "Organisation member",
    is_platform_admin: profile.is_platform_admin,
    staff: activePlatform || [...orgMemberships, ...branchMemberships].some((m) => ["loan_officer", "manager", "tenant_admin"].includes(m.role)),
    org_memberships: orgMemberships,
    branch_memberships: branchMemberships,
    platform_memberships: platformMemberships,
    organisations,
    branches: branchList,
  };
}

async function activateLiveUser(client: RybelSupabaseClient, userId: string) {
  const persona = await loadLivePersona(client, userId);
  writeDemo(null);
  writeLive(persona);
}

async function initialise() {
  const client = getSupabaseClient();
  if (!client || readDemo()) return;
  client.auth.onAuthStateChange((event, authSession) => {
    if (event === "SIGNED_OUT") { writeLive(null); return; }
    if (["SIGNED_IN", "USER_UPDATED"].includes(event) && authSession?.user) {
      void activateLiveUser(client, authSession.user.id).catch(() => writeLive(null));
    }
  });
  const { data } = await client.auth.getSession();
  if (data.session?.user) await activateLiveUser(client, data.session.user.id);
}

/** Wait for live auth restoration before applying the existing workspace route guard. */
export function sessionReady(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  readyPromise ??= initialise().catch(() => writeLive(null));
  return readyPromise;
}

export const getSession = read;
export function signIn(personaId: string) {
  const persona = personas.find((p) => p.id === personaId);
  if (!persona) throw new Error("Unknown demonstration persona.");
  writeLive(null);
  writeDemo({ source: "demo", personaId, ctx: defaultContext(persona), mfa: "not_configured" });
}
export async function signInWithPassword(email: string, password: string) {
  const client = getSupabaseClient();
  if (!client) throw new Error("Live sign-in is not configured.");
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
  await activateLiveUser(client, data.user.id);
}
export function signOut() {
  const wasLive = Boolean(liveSession);
  writeLive(null);
  writeDemo(null);
  if (wasLive) void getSupabaseClient()?.auth.signOut();
}
export function setContext(ctx: Context) {
  const session = read();
  if (!session) return;
  if (session.source === "live") { liveSession = { ...session, ctx }; notify(); }
  else writeDemo({ ...session, ctx });
}
export function getPersona(session: Session | null): Persona | null {
  if (!session) return null;
  if (session.source === "live") return livePersona?.id === session.personaId ? livePersona : null;
  return personas.find((p) => p.id === session.personaId) ?? null;
}
export function useSession() {
  return useSyncExternalStore((listener) => {
    subscribers.add(listener);
    void sessionReady();
    return () => subscribers.delete(listener);
  }, read, () => null);
}

export const emptySessionContext = emptyContext;
