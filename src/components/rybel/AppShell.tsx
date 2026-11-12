import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { LogOut, Menu, ShieldAlert } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { activeBranches, activeOrgs, allowedWorkspaces, canAccessPlatform, effectiveRole } from "@/lib/rybel/access";
import { getPersona, setContext, signOut, useSession } from "@/lib/rybel/session";
import { recordAudit } from "@/lib/rybel/audit";
import { Logo } from "./Logo";
import { workspaces } from "./workspaces";

const ORG_LEVEL = "__org__";

function ContextSwitcher() {
  const s = useSession(); const p = getPersona(s);
  if (!s || !p) return null;
  const orgs = activeOrgs(p); const brs = activeBranches(p, s.ctx.organisationId);
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <Select value={s.ctx.organisationId ?? ""} onValueChange={(o) => { setContext({ organisationId: o, branchId: activeBranches(p, o)[0]?.id ?? null }); recordAudit({ actor: p.full_name, role: "-", organisationId: o, branchId: null, action: "context.switch_organisation", subject: o }); }}>
        <SelectTrigger aria-label="Organisation" className="bg-card"><SelectValue placeholder="No organisation" /></SelectTrigger>
        <SelectContent>{orgs.map((o) => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}</SelectContent>
      </Select>
      <Select value={s.ctx.branchId ?? ORG_LEVEL} onValueChange={(b) => setContext({ ...s.ctx, branchId: b === ORG_LEVEL ? null : b })}>
        <SelectTrigger aria-label="Branch" className="bg-card"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value={ORG_LEVEL}>Organisation level</SelectItem>
          {brs.map((b) => <SelectItem key={b.id} value={b.id}>{b.name} · {b.code}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

function Nav({ onNavigate }: { onNavigate?: (() => void) | undefined }) {
  const s = useSession(); const p = getPersona(s);
  const loc = useRouterState({ select: (r) => r.location });
  if (!s || !p) return null;
  const allowed = allowedWorkspaces(p, s.ctx);
  const currentView = (loc.search as { view?: string }).view ?? "home";
  return (
    <nav className="flex flex-col gap-5" aria-label="Workspaces">
      {allowed.length === 0 && <p className="text-sm text-sidebar-foreground/70">No workspace is available in this context.</p>}
      {allowed.map((w) => { const ws = workspaces[w]; const active = loc.pathname === ws.path; return (
        <div key={w}>
          <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-sidebar-foreground/60">{ws.label}</p>
          {ws.nav.map((n) => { const on = active && currentView === n.view; return (
            <Link key={n.view} to={ws.path} search={{ view: n.view }} onClick={onNavigate}
              className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors ${on ? "bg-sidebar-primary text-sidebar-primary-foreground font-semibold" : "text-sidebar-foreground/85 hover:bg-sidebar-accent"}`}>
              <n.icon className="h-4 w-4 shrink-0" />{n.label}
            </Link>); })}
        </div>); })}
    </nav>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const s = useSession(); const p = getPersona(s); const navigate = useNavigate(); const [open, setOpen] = useState(false);
  if (!s || !p) return null;
  const role = effectiveRole(p, s.ctx);
  const side = (close?: () => void) => (
    <div className="flex h-full flex-col gap-6 bg-sidebar p-4 text-sidebar-foreground">
      <div className="flex items-center gap-2"><Logo variant="light" className="h-8 bg-sidebar-foreground/95 px-1" /><span className="font-display text-lg">Origin</span></div>
      <div className="flex-1 overflow-y-auto"><Nav onNavigate={close} /></div>
      <p className="text-[11px] leading-snug text-sidebar-foreground/60">Synthetic demonstration data. Not connected to any live lender.</p>
    </div>
  );
  return (
    <div className="flex min-h-screen w-full bg-background">
      <aside className="hidden w-64 shrink-0 lg:block">{<div className="sticky top-0 h-screen">{side()}</div>}</aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b bg-background/95 px-4 py-3 backdrop-blur sm:px-6">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <Sheet open={open} onOpenChange={setOpen}>
                <SheetTrigger asChild><Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu"><Menu /></Button></SheetTrigger>
                <SheetContent side="left" className="w-72 border-0 p-0"><SheetTitle className="sr-only">Navigation</SheetTitle>{side(() => setOpen(false))}</SheetContent>
              </Sheet>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{p.full_name}</p>
                <p className="truncate text-xs text-muted-foreground">{canAccessPlatform(p) ? "Platform administrator" : role ? role.replace(/_/g, " ") : "No active role here"}{p.staff && <> · <span className="inline-flex items-center gap-1"><ShieldAlert className="h-3 w-3" />MFA not yet active</span></>}</p>
              </div>
            </div>
            <Button variant="outline" size="sm" onClick={() => { signOut(); navigate({ to: "/auth", replace: true }); }}><LogOut className="h-4 w-4" /><span className="hidden sm:inline">Sign out</span></Button>
          </div>
          <div className="mt-3 flex flex-col gap-2 md:flex-row md:items-center"><Badge variant="secondary" className="w-fit shrink-0">Context</Badge><div className="min-w-0 flex-1 md:max-w-xl"><ContextSwitcher /></div></div>
        </header>
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
