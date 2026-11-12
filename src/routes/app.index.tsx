import { createFileRoute, Navigate } from "@tanstack/react-router";
import { allowedWorkspaces } from "@/lib/rybel/access";
import { getPersona, useSession } from "@/lib/rybel/session";
import { workspaces } from "@/components/rybel/workspaces";

export const Route = createFileRoute("/app/")({ component: Home });
function Home() {
  const s = useSession(); const p = getPersona(s);
  if (!s || !p) return null;
  const first = allowedWorkspaces(p, s.ctx)[0];
  if (!first) return <p className="text-muted-foreground">You have no active role in this organisation or branch. Try switching context above.</p>;
  return <Navigate to={workspaces[first].path} search={{ view: "home" }} replace />;
}
