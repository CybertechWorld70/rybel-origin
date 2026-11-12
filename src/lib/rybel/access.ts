import { branches, organisations } from "./data";
import type { Persona, RoleKey, WorkspaceId } from "./types";

export interface Context { organisationId: string | null; branchId: string | null }

export const workspaceRoles: Record<WorkspaceId, RoleKey[]> = {
  applicant: ["applicant"],
  "group-rep": ["group_representative"],
  "group-member": ["group_member"],
  officer: ["loan_officer"],
  manager: ["manager"],
  admin: ["tenant_admin"],
};

export function activeOrgs(p: Persona) {
  if (p.is_platform_admin) return organisations;
  const ids = p.org_memberships.filter((m) => m.status === "active").map((m) => m.organisation_id);
  return organisations.filter((o) => ids.includes(o.id) && o.status === "active");
}
export function activeBranches(p: Persona, orgId: string | null) {
  if (!orgId) return [];
  const ids = p.branch_memberships.filter((m) => m.status === "active" && m.organisation_id === orgId).map((m) => m.branch_id);
  return branches.filter((b) => b.organisation_id === orgId && ids.includes(b.id) && b.status === "active");
}
/** Branch role overrides org role when a branch is selected; suspended memberships grant nothing. */
export function effectiveRole(p: Persona, ctx: Context): RoleKey | null {
  if (!ctx.organisationId) return null;
  const org = p.org_memberships.find((m) => m.organisation_id === ctx.organisationId && m.status === "active");
  if (!org) return null;
  if (ctx.branchId) {
    const br = p.branch_memberships.find((m) => m.branch_id === ctx.branchId && m.organisation_id === ctx.organisationId && m.status === "active");
    if (br) return br.role;
  }
  return org.role;
}
export function canAccess(p: Persona, ctx: Context, ws: WorkspaceId): boolean {
  if (ws === "admin" && p.is_platform_admin) return true;
  const role = effectiveRole(p, ctx);
  return !!role && workspaceRoles[ws].includes(role);
}
export function allowedWorkspaces(p: Persona, ctx: Context): WorkspaceId[] {
  return (Object.keys(workspaceRoles) as WorkspaceId[]).filter((w) => canAccess(p, ctx, w));
}
export function defaultContext(p: Persona): Context {
  const org = activeOrgs(p)[0]?.id ?? null;
  return { organisationId: org, branchId: activeBranches(p, org)[0]?.id ?? null };
}
