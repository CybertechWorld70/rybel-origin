import { describe, expect, it } from "vitest";
import { canAccess, effectiveRole } from "@/lib/rybel/access";
import { formatMoney } from "@/lib/rybel/currency";
import { personas } from "@/lib/rybel/data";
const P = (id: string) => personas.find((p) => p.id === id)!;
describe("access", () => {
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
  it("platform admin reaches admin without membership; tenant admin cannot outside its org", () => {
    expect(canAccess(P("p-root"), { organisationId: null, branchId: null }, "admin")).toBe(true);
    expect(canAccess(P("p-zainab"), { organisationId: "org-harbor", branchId: null }, "admin")).toBe(false);
  });
});
describe("currency", () => {
  it("uses tenant currency", () => {
    expect(formatMoney(1000, { code: "NGN", locale: "en-NG" })).toContain("₦");
    expect(formatMoney(1000, { code: "KES", locale: "en-KE" })).toMatch(/Ksh|KES/);
  });
});
