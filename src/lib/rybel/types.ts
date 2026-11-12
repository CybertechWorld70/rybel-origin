// Typed boundary mirroring staged Migrations 0001 and 0002 (supabase/staging).
export type OrganisationStatus = "active" | "suspended" | "archived";
export type BranchStatus = "active" | "inactive" | "archived";
export type MembershipStatus = "invited" | "active" | "suspended" | "removed";
export type PlatformMembershipStatus = "invited" | "active" | "suspended" | "revoked";

export type RoleKey =
  | "applicant" | "group_representative" | "group_member"
  | "loan_officer" | "manager" | "tenant_admin";

export type WorkspaceId = "applicant" | "group-rep" | "group-member" | "officer" | "manager" | "admin";
export type PlatformRoleKey = "super_admin" | "platform_support" | "platform_auditor";

export interface Organisation { id: string; name: string; slug: string; status: OrganisationStatus; default_currency: string; locale: string }
export interface Branch { id: string; organisation_id: string; name: string; code: string; status: BranchStatus }
export interface OrganisationMembership { organisation_id: string; role: RoleKey; status: MembershipStatus; permissions?: string[] }
export interface BranchMembership { organisation_id: string; branch_id: string; role: RoleKey; status: MembershipStatus; permissions?: string[] }
export interface PlatformMembership {
  id: string;
  role: string;
  status: PlatformMembershipStatus;
  permissions: string[];
}
export interface AccessSubject {
  org_memberships: OrganisationMembership[];
  branch_memberships: BranchMembership[];
  platform_memberships: PlatformMembership[];
  /** Live boundaries supply their own visible rows; demos use the synthetic fixtures. */
  organisations?: Organisation[];
  branches?: Branch[];
}
export interface Persona extends AccessSubject {
  id: string; full_name: string; email: string; title: string;
  /** Compatibility display/synchronization field only. Authorization must ignore it. */
  is_platform_admin: boolean; staff: boolean;
}
export type LiabilityMode = "individual" | "group_guarantee" | "joint_and_several";
export interface LiabilityOption { mode: LiabilityMode; label: string; enabled: boolean; calculationApproved: boolean }
