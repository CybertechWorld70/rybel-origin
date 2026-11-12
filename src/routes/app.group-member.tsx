import { createFileRoute } from "@tanstack/react-router";
import { WorkspaceView } from "@/components/rybel/Views";
import { viewSearch } from "@/lib/rybel/guard";

export const Route = createFileRoute("/app/group-member")({
  validateSearch: viewSearch,
  head: () => ({ meta: [{ title: "group-member workspace — Rybel Origin" }] }),
  component: Page,
});
function Page() { const { view } = Route.useSearch(); return <WorkspaceView ws="group-member" view={view} />; }
