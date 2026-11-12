import { useEffect, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { applications, branches, defaultLiabilityOptions, organisations, personas, type DemoApplication } from "@/lib/rybel/data";
import { canAccess, canAccessPlatform, effectiveRole } from "@/lib/rybel/access";
import { formatMoney } from "@/lib/rybel/currency";
import { readAudit, recordAudit, type AuditEvent } from "@/lib/rybel/audit";
import { getPersona, useSession } from "@/lib/rybel/session";
import type { WorkspaceId } from "@/lib/rybel/types";
import { workspaces } from "./workspaces";

function useCtx() {
  const s = useSession(); const p = getPersona(s)!;
  const org = organisations.find((o) => o.id === s?.ctx.organisationId) ?? null;
  const branch = branches.find((b) => b.id === s?.ctx.branchId) ?? null;
  const money = (n: number) => (org ? formatMoney(n, { code: org.default_currency, locale: org.locale }) : String(n));
  return { s: s!, p, org, branch, money, role: s ? effectiveRole(p, s.ctx) : null };
}
const statusTone: Record<string, string> = { approved: "bg-primary text-primary-foreground", declined: "bg-destructive text-destructive-foreground", returned: "bg-warning text-warning-foreground", recommended: "bg-accent text-accent-foreground" };
const StatusBadge = ({ s }: { s: string }) => <Badge variant="secondary" className={statusTone[s] ?? ""}>{s.replace("_", " ")}</Badge>;

function Header({ title, sub }: { title: string; sub: string }) {
  return <div className="mb-6"><h1 className="font-display text-2xl text-foreground sm:text-3xl">{title}</h1><p className="mt-1 text-sm text-muted-foreground">{sub}</p></div>;
}
function Stat({ label, value }: { label: string; value: ReactNode }) {
  return <Card><CardContent className="p-5"><p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p><p className="mt-2 font-display text-2xl">{value}</p></CardContent></Card>;
}

function AppTable({ rows, action }: { rows: DemoApplication[]; action?: ((a: DemoApplication) => ReactNode) | undefined }) {
  const { money } = useCtx();
  if (!rows.length) return <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">No applications in this context.</p>;
  return (
    <div className="overflow-x-auto rounded-md border bg-card">
      <Table><TableHeader><TableRow><TableHead>ID</TableHead><TableHead>Applicant</TableHead><TableHead className="hidden md:table-cell">Product</TableHead><TableHead className="text-right">Amount</TableHead><TableHead>Status</TableHead>{action && <TableHead />}</TableRow></TableHeader>
        <TableBody>{rows.map((a) => <TableRow key={a.id}><TableCell className="font-mono text-xs">{a.id}</TableCell><TableCell>{a.applicant}</TableCell><TableCell className="hidden md:table-cell">{a.product}</TableCell><TableCell className="text-right tabular-nums">{money(a.amount)}</TableCell><TableCell><StatusBadge s={a.status} /></TableCell>{action && <TableCell className="text-right">{action(a)}</TableCell>}</TableRow>)}</TableBody>
      </Table>
    </div>
  );
}
function useScopedApps() {
  const { s } = useCtx();
  return applications.filter((a) => a.org === s.ctx.organisationId && (!s.ctx.branchId || a.branch === s.ctx.branchId));
}

function useAudit() {
  const [ev, setEv] = useState<AuditEvent[]>([]);
  useEffect(() => { const f = () => setEv(readAudit()); f(); window.addEventListener("rybel-audit", f); return () => window.removeEventListener("rybel-audit", f); }, []);
  return ev;
}
function AuditLog({ filter }: { filter?: string | undefined }) {
  const { s } = useCtx(); const ev = useAudit().filter((e) => (!filter || e.action.startsWith(filter)) && (!s.ctx.organisationId || !e.organisationId || e.organisationId === s.ctx.organisationId));
  return (
    <Card><CardHeader><CardTitle>Audit trail</CardTitle><CardDescription>Recorded in this browser for demonstration. Not immutable — tamper-evidence requires backend enforcement in a later migration.</CardDescription></CardHeader>
      <CardContent>{ev.length === 0 ? <p className="text-sm text-muted-foreground">No events yet.</p> :
        <ul className="divide-y">{ev.map((e) => <li key={e.id} className="py-3 text-sm"><div className="flex flex-wrap items-center gap-2"><Badge variant="outline" className="font-mono">{e.action}</Badge><span className="font-medium">{e.subject}</span></div><p className="mt-1 text-xs text-muted-foreground">{new Date(e.at).toLocaleString()} · {e.actor} ({e.role}){e.detail ? ` — ${e.detail}` : ""}</p></li>)}</ul>}</CardContent></Card>
  );
}

function DecisionForm({ app, kind }: { app: DemoApplication; kind: "recommendation" | "decision" }) {
  const { p, role, s } = useCtx(); const [outcome, setOutcome] = useState(""); const [why, setWhy] = useState(""); const [done, setDone] = useState(false);
  const opts = kind === "recommendation" ? ["recommend_approve", "recommend_decline", "request_information"] : ["approve", "decline", "return_to_officer"];
  if (done) return <Badge>Logged</Badge>;
  return (
    <form className="flex flex-col gap-2 text-left sm:min-w-64" onSubmit={(e) => { e.preventDefault(); if (!outcome || why.trim().length < 10) { toast.error("Choose an outcome and give a rationale (10+ characters)."); return; }
      recordAudit({ actor: p.full_name, role: role ?? "-", organisationId: s.ctx.organisationId, branchId: s.ctx.branchId, action: `${kind}.${outcome}`, subject: app.id, detail: why.trim() }); setDone(true); toast.success(`${kind === "recommendation" ? "Recommendation" : "Decision"} recorded for ${app.id}`); }}>
      <Select value={outcome} onValueChange={setOutcome}><SelectTrigger aria-label="Outcome"><SelectValue placeholder="Outcome" /></SelectTrigger><SelectContent>{opts.map((o) => <SelectItem key={o} value={o}>{o.replace(/_/g, " ")}</SelectItem>)}</SelectContent></Select>
      <Textarea aria-label="Rationale" placeholder="Rationale (required)" value={why} onChange={(e) => setWhy(e.target.value)} rows={2} />
      <Button type="submit" size="sm">Record {kind}</Button>
    </form>
  );
}

function LiabilityPanel({ editable }: { editable: boolean }) {
  const [opts, setOpts] = useState(defaultLiabilityOptions);
  return (
    <Card><CardHeader><CardTitle>Group liability options</CardTitle><CardDescription>Configurable per tenant. Liability amounts are not calculated for modes without an approved method.</CardDescription></CardHeader>
      <CardContent className="space-y-3">{opts.map((o, i) => (
        <div key={o.mode} className="flex items-center justify-between gap-3 rounded-md border p-3">
          <div className="min-w-0"><p className="text-sm font-medium">{o.label}</p><p className="text-xs text-muted-foreground">{o.calculationApproved ? "Calculation method approved" : "Calculation pending approval — no amounts computed"}</p></div>
          <Switch aria-label={o.label} checked={o.enabled} disabled={!editable} onCheckedChange={(v) => setOpts(opts.map((x, j) => (j === i ? { ...x, enabled: v } : x)))} />
        </div>))}</CardContent></Card>
  );
}

export function WorkspaceView({ ws, view }: { ws: WorkspaceId; view: string }) {
  const { s, p, org, branch, money, role } = useCtx();
  const apps = useScopedApps();
  if (!canAccess(p, s.ctx, ws)) return (
    <Card className="mx-auto max-w-lg"><CardHeader><CardTitle>Not available in this context</CardTitle><CardDescription>The {workspaces[ws].label} workspace needs a matching active membership in the selected organisation{s.ctx.branchId ? " and branch" : ""}. Switch context above or open another workspace.</CardDescription></CardHeader>
      <CardContent><Button asChild variant="outline"><Link to="/app">Go to my workspaces</Link></Button></CardContent></Card>
  );
  const where = `${org?.name ?? "No organisation"}${branch ? ` · ${branch.name}` : " · organisation level"}`;
  const label = workspaces[ws].label;

  if (view === "audit") return <><Header title={`${label} audit log`} sub={where} /><AuditLog filter={ws === "officer" ? "recommendation" : ws === "manager" ? "decision" : undefined} /></>;

  switch (ws) {
    case "applicant": {
      const mine = apps.filter((a) => a.applicant === p.full_name);
      return <><Header title={`Welcome, ${p.full_name.split(" ")[0]}`} sub={where} />
        {view === "tasks" ? <Card><CardContent className="space-y-2 p-5 text-sm"><p>☐ Upload 6 months of bank statements</p><p>☐ Confirm business address</p><p className="text-muted-foreground">Document upload arrives in a later stage.</p></CardContent></Card> :
        <div className="space-y-6">{view === "home" && <div className="grid gap-4 sm:grid-cols-3"><Stat label="Active applications" value={mine.length} /><Stat label="Outstanding tasks" value={2} /><Stat label="Currency" value={org?.default_currency} /></div>}<AppTable rows={mine} /></div>}</>;
    }
    case "group-rep":
    case "group-member": {
      const group = apps.filter((a) => a.kind === "group");
      const members = ["Tunde Bakare (rep)", "Ngozi Eze", "Halima Bello", "Emeka Ude", "Ruth Ojo"];
      const isRep = ws === "group-rep";
      return <><Header title={isRep ? "Ọja Traders group" : "Your group tasks"} sub={where} />
        <div className="space-y-6">
          {view === "home" && <div className="grid gap-4 sm:grid-cols-3"><Stat label="Members" value={members.length} /><Stat label="Group request" value={money(2500000)} /><Stat label="Tasks complete" value={isRep ? "3 / 5" : "1 / 2"} /></div>}
          {view === "members" && <Card><CardContent className="divide-y p-0">{members.map((m, i) => <div key={m} className="flex items-center justify-between p-4 text-sm"><span>{m}</span><Badge variant={i < 3 ? "default" : "secondary"}>{i < 3 ? "documents in" : "pending"}</Badge></div>)}</CardContent></Card>}
          {view === "invite" && <Card className="max-w-md"><CardHeader><CardTitle>Invite a member</CardTitle><CardDescription>Invitations will be delivered once messaging is connected.</CardDescription></CardHeader><CardContent><form className="space-y-3" onSubmit={(e) => { e.preventDefault(); toast.success("Invitation drafted (demo)"); }}><Label htmlFor="ph">Phone or email</Label><Input id="ph" required placeholder="+234 800 000 0000" /><Button type="submit">Draft invitation</Button></form></CardContent></Card>}
          {(view === "applications" || view === "home") && isRep && <AppTable rows={group} />}
          {view === "tasks" && <Card><CardContent className="space-y-2 p-5 text-sm"><p>☑ Personal details confirmed</p><p>☐ Upload ID document</p><p className="text-muted-foreground">You see only your own tasks; other members' details are hidden.</p></CardContent></Card>}
          {view === "home" && <LiabilityPanel editable={false} />}
        </div></>;
    }
    case "officer": {
      const queue = apps.filter((a) => ["submitted", "in_review", "returned"].includes(a.status));
      return <><Header title="Loan officer workspace" sub={where} /><div className="space-y-6">
        {view === "home" && <div className="grid gap-4 sm:grid-cols-3"><Stat label="In my queue" value={queue.length} /><Stat label="Returned" value={queue.filter((a) => a.status === "returned").length} /><Stat label="Queue value" value={money(queue.reduce((t, a) => t + a.amount, 0))} /></div>}
        <AppTable rows={queue} action={view === "queue" ? (a) => <DecisionForm app={a} kind="recommendation" /> : undefined} />
        {view === "queue" && <p className="text-xs text-muted-foreground">Recommendations are decision support. Final decisions are made by an authorised manager.</p>}
      </div></>;
    }
    case "manager": {
      const queue = apps.filter((a) => a.status === "recommended");
      return <><Header title="Manager workspace" sub={where} /><div className="space-y-6">
        {view === "home" && <div className="grid gap-4 sm:grid-cols-3"><Stat label="Awaiting decision" value={queue.length} /><Stat label="Pipeline" value={apps.length} /><Stat label="Pipeline value" value={money(apps.reduce((t, a) => t + a.amount, 0))} /></div>}
        <AppTable rows={view === "home" ? apps : queue} action={view === "queue" ? (a) => <DecisionForm app={a} kind="decision" /> : undefined} />
      </div></>;
    }
    case "admin": {
      const platform = canAccessPlatform(p);
      return <><Header title={platform ? "Platform administration" : "Tenant administration"} sub={platform ? "All tenants · platform scope" : where} /><div className="space-y-6">
        <Badge variant="outline">{platform ? "Platform administrator — cross-tenant scope" : `Tenant administrator — ${org?.name}`}</Badge>
        {view === "home" && <div className="grid gap-4 sm:grid-cols-3"><Stat label="Organisations" value={platform ? organisations.length : 1} /><Stat label="Branches" value={branches.filter((b) => platform || b.organisation_id === org?.id).length} /><Stat label="Synthetic users" value={personas.length} /></div>}
        {view === "branches" && <div className="grid gap-4 md:grid-cols-2">{organisations.filter((o) => platform || o.id === org?.id).map((o) => <Card key={o.id}><CardHeader><CardTitle className="text-base">{o.name}</CardTitle><CardDescription>{o.default_currency} · {o.locale} · {o.status}</CardDescription></CardHeader><CardContent className="space-y-1 text-sm">{branches.filter((b) => b.organisation_id === o.id).map((b) => <div key={b.id} className="flex justify-between"><span>{b.name} <span className="text-muted-foreground">{b.code}</span></span><Badge variant="secondary">{b.status}</Badge></div>)}</CardContent></Card>)}</div>}
        {view === "members" && <div className="overflow-x-auto rounded-md border bg-card"><Table><TableHeader><TableRow><TableHead>Person</TableHead><TableHead>Organisation role</TableHead><TableHead>Branch roles</TableHead></TableRow></TableHeader><TableBody>{personas.map((u) => { const om = u.org_memberships.filter((m) => platform || m.organisation_id === org?.id); if (!om.length && !(platform && canAccessPlatform(u))) return null; return <TableRow key={u.id}><TableCell>{u.full_name}<div className="text-xs text-muted-foreground">{u.email}</div></TableCell><TableCell className="text-sm">{canAccessPlatform(u) ? "platform admin" : om.map((m) => `${m.role.replace(/_/g, " ")}${platform ? ` @ ${m.organisation_id}` : ""}`).join(", ")}</TableCell><TableCell className="text-sm">{u.branch_memberships.filter((m) => platform || m.organisation_id === org?.id).map((m) => <div key={m.branch_id}>{branches.find((b) => b.id === m.branch_id)?.name}: {m.role.replace(/_/g, " ")} {m.status !== "active" && <Badge variant="destructive" className="ml-1">{m.status}</Badge>}</div>)}</TableCell></TableRow>; })}</TableBody></Table></div>}
        {view === "settings" && <div className="grid gap-4 lg:grid-cols-2"><Card><CardHeader><CardTitle>Currency formatting</CardTitle><CardDescription>Stored per organisation (default_currency). NGN is the synthetic demo default.</CardDescription></CardHeader><CardContent className="space-y-2 text-sm">{organisations.filter((o) => platform || o.id === org?.id).map((o) => <div key={o.id} className="flex justify-between gap-2"><span>{o.name}</span><span className="tabular-nums">{formatMoney(1234567.5, { code: o.default_currency, locale: o.locale })}</span></div>)}</CardContent></Card><LiabilityPanel editable /></div>}
        {view === "security" && <Card><CardHeader><CardTitle>Staff multi-factor authentication</CardTitle><CardDescription>Readiness only. MFA is <strong>not active</strong> and will be marked active only after enrolment and verification are tested against the live identity provider.</CardDescription></CardHeader><CardContent className="space-y-2 text-sm"><p>☐ Identity provider connected</p><p>☐ Access policies (Migration 0002) installed and tested</p><p>☐ TOTP enrolment verified for staff roles</p><p className="text-muted-foreground">Migration 0001 is staged in the project but has not been executed.</p></CardContent></Card>}
        <p className="sr-only">{role}</p>
      </div></>;
    }
  }
}
