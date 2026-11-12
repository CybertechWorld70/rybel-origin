import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ShieldAlert } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Logo } from "@/components/rybel/Logo";
import { personas } from "@/lib/rybel/data";
import { signIn } from "@/lib/rybel/session";

export const Route = createFileRoute("/auth")({
  head: () => ({ meta: [
    { title: "Sign in — Rybel Origin" }, { name: "description", content: "Sign in to Rybel Origin or explore with synthetic demo personas." },
    { property: "og:title", content: "Sign in — Rybel Origin" }, { property: "og:description", content: "Access your Rybel Origin workspace." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" } ] }),
  component: Auth,
});
function Auth() {
  const navigate = useNavigate();
  const go = (id: string) => { signIn(id); navigate({ to: "/app" }); };
  return (
    <div className="min-h-screen bg-background px-4 py-10">
      <div className="mx-auto grid max-w-5xl gap-8 lg:grid-cols-2">
        <div>
          <Logo className="h-12" />
          <h1 className="mt-6 font-display text-3xl">Sign in to Origin</h1>
          <Card className="mt-6"><CardHeader><CardTitle className="text-base">Email and password</CardTitle><CardDescription>Live sign-in is switched off until the backend and access policies are verified.</CardDescription></CardHeader>
            <CardContent><form className="space-y-3" onSubmit={(e) => e.preventDefault()}><div><Label htmlFor="em">Email</Label><Input id="em" type="email" disabled /></div><div><Label htmlFor="pw">Password</Label><Input id="pw" type="password" disabled /></div><Button disabled className="w-full">Sign in</Button></form>
              <p className="mt-4 flex gap-2 text-xs text-muted-foreground"><ShieldAlert className="h-4 w-4 shrink-0" />Staff multi-factor authentication is prepared but not active.</p></CardContent></Card>
        </div>
        <div>
          <h2 className="font-display text-xl">Explore as a demo persona</h2>
          <p className="mt-1 text-sm text-muted-foreground">All people and lenders are synthetic.</p>
          <div className="mt-4 grid gap-3">{personas.map((p) => (
            <button key={p.id} onClick={() => go(p.id)} className="rounded-lg border bg-card p-4 text-left transition-colors hover:border-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
              <p className="font-semibold">{p.full_name}</p><p className="text-sm text-muted-foreground">{p.title}</p>
            </button>))}</div>
        </div>
      </div>
    </div>
  );
}
