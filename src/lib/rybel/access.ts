import { branches, organisations } from "./data";
import type { AccessSubject, Context as Never, Persona, RoleKey, WorkspaceId } from "./types";

export interface Context { organisationId: string | null; branchId: string | null }

export const workspaceRoles: Record<WorkspaceId, RoleKey[]> = {
  applicant: ["applicant"],
  "group-rep": ["group_representative"],
  "group-member": ["group_member"],
  officer: ["loan_officer"],
  manager: ["manager"],
  admin: ["tenant_admin"],
};

/** Platform scope is resolved only from active platform memberships and their permissions. */
export function activePlatformMemberships(subject: AccessSubject) {
  return subject.platform_memberships.filter((m) => m.status === "active");
}
export function hasPlatformRole(subject: AccessSubject, role: string): boolean {
  return activePlatformMemberships(subject).some((m) => m.role === role);
}
export function hasPlatformPermission(subject: AccessSubject, permission: string): boolean {
  return activePlatformMemberships(subject).some((m) => m.permissions.includes(permission));
}
export function canAccessPlatform(subject: AccessSubject): boolean {
  return hasPlatformPermission(subject, "platform.access");
}

export function activeOrgs(subject: AccessSubject) {
  const available = subject.organisations ?? organisations;
  if (hasPlatformPermission(subject, "platform.organisations.read")) return available.filter((o) => o.status === "active");
  const ids = subject.org_memberships.filter((m) => m.status === "active").map((m) => m.organisation_id);
  return available.filter((o) => ids.includes(o.id) && o.status === "active");
}
export function activeBranches(subject: AccessSubject, orgId: string | null) {
  if (!orgId) return [];
  const available = subject.branches ?? branches;
  const ids = subject.branch_memberships.filter((m) => m.status === "active" && m.organisation_id === orgId).map((m) => m.branch_id);
  return available.filter((b) => b.organisation_id === orgId && ids.includes(b.id) && b.status === "active");
}
/** Branch role overrides org role when a branch is selected; suspended memberships grant nothing. */
export function effectiveRole(subject: AccessSubject, ctx: Context): RoleKey | null {
  if (!ctx.organisationId) return null;
  const org = subject.org_memberships.find((m) => m.organisation_id === ctx.organisationId && m.status === "active");
  if (!org) return null;
  if (ctx.branchId) {
    const br = subject.branch_memberships.find((m) => m.branch_id === ctx.branchId && m.organisation_id === ctx.organisationId && m.status === "active");
    if (br) return br.role;
  }
  return org.role;
}
/** Tenant permissions never fall back to platform permissions. A selected branch uses its own role. */
export function hasTenantPermission(subject: AccessSubject, ctx: Context, permission: string): boolean {
  if (!ctx.organisationId) return false;
  const org = subject.org_memberships.find((m) => m.organisation_id === ctx.organisationId && m.status === "active");
  if (!org) return false;
  if (ctx.branchId) {
    const branch = subject.branch_memberships.find((m) => m.branch_id === ctx.branchId && m.organisation_id === ctx.organisationId && m.status === "active");
    return Boolean(branch?.permissions?.includes(permission));
  }
  return Boolean(org.permissions?.includes(permission));
}
export function canAccess(subject: AccessSubject, ctx: Context, ws: WorkspaceId): boolean {
  if (ws === "admin" && canAccessPlatform(subject)) return true;
  const role = effectiveRole(subject, ctx);
  return Boolean(role && workspaceRoles[ws].includes(role));
}
export function allowedWorkspaces(subject: AccessSubject, ctx: Context): WorkspaceId[] {
  return (Object.keys(workspaceRoles) as WorkspaceId[]).filter((w) => canAccess(subject, ctx, w));
}
export function defaultContext(subject: AccessSubject): Context {
  const org = activeOrgs(subject)[0]?.id ?? null;
  return { organisationId: org, branchId: activeBranches(subject, org)[0]?.id ?? null };
}

// Keeps the public function signature specific for existing UI consumers.
export function getAccessSubject(persona: Persona): AccessSubject {
  return persona;
}
