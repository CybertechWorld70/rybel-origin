import { describe, expect, it } from "vitest";
import { activeOrgs, canAccess, canAccessPlatform, effectiveRole, hasPlatformPermission, hasTenantPermission } from "@/lib/rybel/access";
import { formatMoney } from "@/lib/rybel/currency";
import { demoPlatformMembership, personas } from "@/lib/rybel/data";
const P = (id: string) => personas.find((p) => p.id === id)!;
const greenfield = { organisationId: "org-greenfield", branchId: null };
describe("tenant and branch access", () => {
  it("branch role overrides org role", () => {
    expect(effectiveRole(P("p-ifeoma"), { organisationId: "org-greenfield", branchId: "br-gf-yaba" })).toBe("manager");
    expect(effectiveRole(P("p-ifeoma"), { organisationId: "org-greenfield", branchId: "br-gf-ikeja" })).toBe("loan_officer");
  });
  it("suspended branch membership grants nothing beyond org role", () => {
    expect(canAccess(P("p-chidi"), { organisationId: "org-harbor", branchId: null }, "manager")).toBe(false);
  });
  it("no cross-org access", () => {
    expect(canAccess(P("p-amaka"), { organisationId: "org-harbor", branchId: null }, "applicant")).toBe(false);
  });
  it("tenant permissions evaluate without using platform permissions", () => {
    const subject = { ...P("p-root"), org_memberships: [{ organisation_id: "org-greenfield", role: "applicant" as const, status: "active" as const, permissions: ["applications.read"] }] };
    expect(hasTenantPermission(subject, greenfield, "applications.read")).toBe(true);
    expect(hasTenantPermission(subject, greenfield, "platform.audit.read")).toBe(false);
    expect(hasTenantPermission(subject, { organisationId: "org-harbor", branchId: null }, "applications.read")).toBe(false);
  });
});
describe("independent platform access", () => {
  it("active platform membership reaches admin without any tenant membership", () => {
    expect(canAccess(P("p-root"), { organisationId: null, branchId: null }, "admin")).toBe(true);
    expect(activeOrgs(P("p-root"))).toHaveLength(2);
  });
  it("users.is_platform_admin alone grants no platform access", () => {
    const forged = { ...P("p-amaka"), is_platform_admin: true };
    expect(canAccessPlatform(forged)).toBe(false);
    expect(canAccess(forged, { organisationId: null, branchId: null }, "admin")).toBe(false);
    expect(activeOrgs(forged).map((o) => o.id)).toEqual(["org-greenfield"]);
  });
  it("tenant administrator does not automatically receive platform access", () => {
    expect(canAccess(P("p-zainab"), greenfield, "admin")).toBe(true);
    expect(canAccessPlatform(P("p-zainab"))).toBe(false);
    expect(canAccess(P("p-zainab"), { organisationId: "org-harbor", branchId: null }, "admin")).toBe(false);
  });
  it("platform membership does not imply applicant, officer, manager or tenant-admin membership", () => {
    for (const workspace of ["applicant", "officer", "manager"] as const) {
      expect(canAccess(P("p-root"), greenfield, workspace)).toBe(false);
    }
    expect(effectiveRole(P("p-root"), greenfield)).toBeNull();
    expect(hasTenantPermission(P("p-root"), greenfield, "platform.access")).toBe(false);
  });
  it("suspended and revoked platform memberships grant nothing", () => {
    for (const status of ["invited", "suspended", "revoked"] as const) {
      const subject = { ...P("p-root"), platform_memberships: [demoPlatformMembership("super_admin", status)] };
      expect(canAccessPlatform(subject)).toBe(false);
      expect(canAccess(subject, { organisationId: null, branchId: null }, "admin")).toBe(false);
    }
  });
  it("support can manage memberships but cannot read audit; auditor is the reverse", () => {
    const support = { ...P("p-root"), platform_memberships: [demoPlatformMembership("platform_support")] };
    const auditor = { ...P("p-root"), platform_memberships: [demoPlatformMembership("platform_auditor")] };
    expect(hasPlatformPermission(support, "platform.memberships.manage")).toBe(true);
    expect(hasPlatformPermission(support, "platform.audit.read")).toBe(false);
    expect(hasPlatformPermission(auditor, "platform.audit.read")).toBe(true);
    expect(hasPlatformPermission(auditor, "platform.memberships.manage")).toBe(false);
  });
  it("dual platform and tenant memberships remain valid in separate scopes", () => {
    const dual = { ...P("p-root"), org_memberships: P("p-zainab").org_memberships };
    expect(canAccessPlatform(dual)).toBe(true);
    expect(canAccess(dual, greenfield, "admin")).toBe(true);
    expect(effectiveRole(dual, greenfield)).toBe("tenant_admin");
    expect(effectiveRole(dual, { organisationId: "org-harbor", branchId: null })).toBeNull();
  });
});
describe("currency", () => {
  it("uses tenant currency", () => {
    expect(formatMoney(1000, { code: "NGN", locale: "en-NG" })).toContain("₦");
    expect(formatMoney(1000, { code: "KES", locale: "en-KE" })).toMatch(/Ksh|KES/);
  });
});
