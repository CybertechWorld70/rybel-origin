import { createFileRoute } from "@tanstack/react-router";
import { WorkspaceView } from "@/components/rybel/Views";
import { viewSearch } from "@/lib/rybel/guard";

export const Route = createFileRoute("/app/admin")({
  validateSearch: viewSearch,
  head: () => ({ meta: [{ title: "admin workspace — Rybel Origin" }] }),
  component: Page,
});
function Page() { const { view } = Route.useSearch(); return <WorkspaceView ws="admin" view={view} />; }
