import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/rybel/Logo";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    { title: "Rybel Origin — Loan origination for modern lenders" },
    { name: "description", content: "Multi-tenant loan origination and management for applicants, groups, officers, managers and administrators." },
    { property: "og:title", content: "Rybel Origin" }, { property: "og:description", content: "Loan origination and management, built for every role in the lending journey." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" } ] }),
  component: Index,
});
const roles = [["Applicants", "Guided applications, tasks and clear status."], ["Groups", "Representatives coordinate; members see only their own tasks."], ["Loan officers", "Work queues and audited recommendations."], ["Managers", "Decision queues with recorded rationale."], ["Administrators", "Tenant and platform controls, kept separate."], ["Multi-branch", "Different roles in different organisations and branches."]];
function Index() {
  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5"><Logo /><Button asChild variant="outline"><Link to="/auth">Sign in</Link></Button></header>
      <section className="mx-auto max-w-6xl px-4 py-16 sm:py-24">
        <p className="text-sm font-semibold uppercase tracking-wider text-primary">Rybel Origin</p>
        <h1 className="mt-3 max-w-3xl font-display text-4xl leading-tight sm:text-6xl">Loan origination that keeps every decision on the record.</h1>
        <p className="mt-5 max-w-xl text-lg text-muted-foreground">One platform for applicants, lending groups and staff — across organisations and branches.</p>
        <div className="mt-8 flex flex-wrap gap-3"><Button asChild size="lg"><Link to="/auth">Explore the demo</Link></Button></div>
      </section>
      <section className="bg-primary py-16 text-primary-foreground"><div className="mx-auto grid max-w-6xl gap-6 px-4 sm:grid-cols-2 lg:grid-cols-3">{roles.map(([t, d]) => <div key={t} className="rounded-lg border border-primary-foreground/20 p-5"><h2 className="font-display text-xl">{t}</h2><p className="mt-2 text-sm text-primary-foreground/80">{d}</p></div>)}</div></section>
      <footer className="mx-auto max-w-6xl px-4 py-8 text-xs text-muted-foreground">Independent portfolio project. Synthetic data only.</footer>
    </div>
  );
}
