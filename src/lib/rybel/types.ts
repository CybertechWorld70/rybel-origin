// Typed boundary mirroring staged Migration 0001 (supabase/staging). Not yet backed by a live database.
export type OrganisationStatus = "active" | "suspended" | "archived";
export type BranchStatus = "active" | "inactive" | "archived";
export type MembershipStatus = "invited" | "active" | "suspended" | "removed";

export type RoleKey =
  | "applicant" | "group_representative" | "group_member"
  | "loan_officer" | "manager" | "tenant_admin";

export type WorkspaceId = "applicant" | "group-rep" | "group-member" | "officer" | "manager" | "admin";

export interface Organisation { id: string; name: string; slug: string; status: OrganisationStatus; default_currency: string; locale: string }
export interface Branch { id: string; organisation_id: string; name: string; code: string; status: BranchStatus }
export interface OrganisationMembership { organisation_id: string; role: RoleKey; status: MembershipStatus }
export interface BranchMembership { organisation_id: string; branch_id: string; role: RoleKey; status: MembershipStatus }
export interface Persona {
  id: string; full_name: string; email: string; title: string;
  is_platform_admin: boolean; staff: boolean;
  org_memberships: OrganisationMembership[]; branch_memberships: BranchMembership[];
}
export type LiabilityMode = "individual" | "group_guarantee" | "joint_and_several";
export interface LiabilityOption { mode: LiabilityMode; label: string; enabled: boolean; calculationApproved: boolean }
