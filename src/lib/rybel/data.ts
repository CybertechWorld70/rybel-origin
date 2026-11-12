// SYNTHETIC DEMONSTRATION DATA ONLY — no real customers or institutions.
import type { Branch, LiabilityOption, Organisation, Persona, PlatformMembership, PlatformMembershipStatus, PlatformRoleKey } from "./types";

export const organisations: Organisation[] = [
  { id: "org-greenfield", name: "Greenfield Microfinance (Demo)", slug: "greenfield", status: "active", default_currency: "NGN", locale: "en-NG" },
  { id: "org-harbor", name: "Harbor Credit Co-op (Demo)", slug: "harbor", status: "active", default_currency: "KES", locale: "en-KE" },
];
export const branches: Branch[] = [
  { id: "br-gf-ikeja", organisation_id: "org-greenfield", name: "Ikeja", code: "GF-IKJ", status: "active" },
  { id: "br-gf-yaba", organisation_id: "org-greenfield", name: "Yaba", code: "GF-YAB", status: "active" },
  { id: "br-gf-abuja", organisation_id: "org-greenfield", name: "Wuse, Abuja", code: "GF-WUS", status: "inactive" },
  { id: "br-hb-nairobi", organisation_id: "org-harbor", name: "Nairobi CBD", code: "HB-NBO", status: "active" },
];

// Mirrors Migration 0002's exact system-role seed reconciliation for demo evaluation.
export const platformRolePermissions: Record<PlatformRoleKey, string[]> = {
  super_admin: ["platform.access", "platform.organisations.read", "platform.memberships.read", "platform.memberships.manage", "platform.audit.read"],
  platform_support: ["platform.access", "platform.organisations.read", "platform.memberships.read", "platform.memberships.manage"],
  platform_auditor: ["platform.access", "platform.organisations.read", "platform.memberships.read", "platform.audit.read"],
};
export function demoPlatformMembership(role: PlatformRoleKey, status: PlatformMembershipStatus = "active"): PlatformMembership {
  return { id: `demo-platform-${role}-${status}`, role, status, permissions: platformRolePermissions[role] };
}

const a = "active" as const;
export const personas: Persona[] = [
  { id: "p-amaka", full_name: "Amaka Obi", email: "amaka@demo.rybel", title: "Individual applicant", is_platform_admin: false, staff: false,
    org_memberships: [{ organisation_id: "org-greenfield", role: "applicant", status: a }], branch_memberships: [], platform_memberships: [] },
  { id: "p-tunde", full_name: "Tunde Bakare", email: "tunde@demo.rybel", title: "Group representative · Ọja Traders", is_platform_admin: false, staff: false,
    org_memberships: [{ organisation_id: "org-greenfield", role: "group_representative", status: a }], branch_memberships: [], platform_memberships: [] },
  { id: "p-ngozi", full_name: "Ngozi Eze", email: "ngozi@demo.rybel", title: "Group member · Ọja Traders", is_platform_admin: false, staff: false,
    org_memberships: [{ organisation_id: "org-greenfield", role: "group_member", status: a }], branch_memberships: [], platform_memberships: [] },
  { id: "p-ifeoma", full_name: "Ifeoma Nwosu", email: "ifeoma@demo.rybel", title: "Loan officer (2 branches)", is_platform_admin: false, staff: true,
    org_memberships: [{ organisation_id: "org-greenfield", role: "loan_officer", status: a }],
    branch_memberships: [
      { organisation_id: "org-greenfield", branch_id: "br-gf-ikeja", role: "loan_officer", status: a },
      { organisation_id: "org-greenfield", branch_id: "br-gf-yaba", role: "manager", status: a },
    ], platform_memberships: [] },
  { id: "p-chidi", full_name: "Chidi Okafor", email: "chidi@demo.rybel", title: "Branch manager (2 organisations)", is_platform_admin: false, staff: true,
    org_memberships: [
      { organisation_id: "org-greenfield", role: "manager", status: a },
      { organisation_id: "org-harbor", role: "loan_officer", status: a },
    ],
    branch_memberships: [
      { organisation_id: "org-greenfield", branch_id: "br-gf-ikeja", role: "manager", status: a },
      { organisation_id: "org-harbor", branch_id: "br-hb-nairobi", role: "loan_officer", status: a },
      { organisation_id: "org-greenfield", branch_id: "br-gf-yaba", role: "manager", status: "suspended" },
    ], platform_memberships: [] },
  { id: "p-zainab", full_name: "Zainab Musa", email: "zainab@demo.rybel", title: "Tenant administrator", is_platform_admin: false, staff: true,
    org_memberships: [{ organisation_id: "org-greenfield", role: "tenant_admin", status: a }], branch_memberships: [], platform_memberships: [] },
  { id: "p-root", full_name: "Seun Adeyemi", email: "seun@demo.rybel", title: "Platform administrator", is_platform_admin: true, staff: true,
    org_memberships: [], branch_memberships: [], platform_memberships: [demoPlatformMembership("super_admin")] },
];

export const defaultLiabilityOptions: LiabilityOption[] = [
  { mode: "individual", label: "Individual liability", enabled: true, calculationApproved: true },
  { mode: "group_guarantee", label: "Group guarantee (cross-guarantee)", enabled: true, calculationApproved: false },
  { mode: "joint_and_several", label: "Joint and several liability", enabled: false, calculationApproved: false },
];

export type AppStatus = "draft" | "submitted" | "in_review" | "recommended" | "approved" | "declined" | "returned";
export interface DemoApplication { id: string; org: string; branch: string; applicant: string; product: string; amount: number; status: AppStatus; kind: "individual" | "group"; updated: string }
export const applications: DemoApplication[] = [
  { id: "APP-1042", org: "org-greenfield", branch: "br-gf-ikeja", applicant: "Amaka Obi", product: "SME Working Capital", amount: 750000, status: "in_review", kind: "individual", updated: "2026-11-10" },
  { id: "APP-1043", org: "org-greenfield", branch: "br-gf-ikeja", applicant: "Ọja Traders (5)", product: "Group Trade Loan", amount: 2500000, status: "submitted", kind: "group", updated: "2026-11-11" },
  { id: "APP-1044", org: "org-greenfield", branch: "br-gf-yaba", applicant: "Kelechi Uba", product: "Asset Finance", amount: 1200000, status: "recommended", kind: "individual", updated: "2026-11-09" },
  { id: "APP-1045", org: "org-greenfield", branch: "br-gf-yaba", applicant: "Bisi Alade", product: "SME Working Capital", amount: 400000, status: "returned", kind: "individual", updated: "2026-11-08" },
  { id: "APP-2001", org: "org-harbor", branch: "br-hb-nairobi", applicant: "Wanjiru Kamau", product: "Boda Asset Loan", amount: 180000, status: "in_review", kind: "individual", updated: "2026-11-11" },
];
