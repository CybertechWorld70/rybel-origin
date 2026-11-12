import { Briefcase, ClipboardCheck, FileText, Gavel, Home, ListChecks, Settings, ShieldCheck, Users, UserPlus, ScrollText, Building2 } from "lucide-react";
import type { WorkspaceId } from "@/lib/rybel/types";

export interface NavItem { view: string; label: string; icon: typeof Home }
export const workspaces: Record<WorkspaceId, { label: string; path: `/app/${WorkspaceId}`; nav: NavItem[] }> = {
  applicant: { label: "Applicant", path: "/app/applicant", nav: [
    { view: "home", label: "Overview", icon: Home }, { view: "applications", label: "My applications", icon: FileText }, { view: "tasks", label: "Tasks", icon: ListChecks } ] },
  "group-rep": { label: "Group representative", path: "/app/group-rep", nav: [
    { view: "home", label: "Overview", icon: Home }, { view: "members", label: "Members", icon: Users }, { view: "invite", label: "Invite member", icon: UserPlus }, { view: "applications", label: "Group application", icon: FileText } ] },
  "group-member": { label: "Group member", path: "/app/group-member", nav: [
    { view: "home", label: "Overview", icon: Home }, { view: "tasks", label: "My tasks", icon: ListChecks } ] },
  officer: { label: "Loan officer", path: "/app/officer", nav: [
    { view: "home", label: "Work overview", icon: Home }, { view: "queue", label: "Application queue", icon: Briefcase }, { view: "audit", label: "Recommendation log", icon: ScrollText } ] },
  manager: { label: "Manager", path: "/app/manager", nav: [
    { view: "home", label: "Decision overview", icon: Home }, { view: "queue", label: "Decision queue", icon: Gavel }, { view: "audit", label: "Decision log", icon: ScrollText } ] },
  admin: { label: "Administrator", path: "/app/admin", nav: [
    { view: "home", label: "System overview", icon: Home }, { view: "branches", label: "Organisations & branches", icon: Building2 }, { view: "members", label: "Memberships", icon: Users }, { view: "settings", label: "Tenant settings", icon: Settings }, { view: "security", label: "Security & MFA", icon: ShieldCheck }, { view: "audit", label: "Audit log", icon: ClipboardCheck } ] },
};
