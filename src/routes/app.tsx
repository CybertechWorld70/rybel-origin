import { createFileRoute, Outlet } from "@tanstack/react-router";
import { AppShell } from "@/components/rybel/AppShell";
import { requireSession } from "@/lib/rybel/guard";

export const Route = createFileRoute("/app")({
  ssr: false,
  beforeLoad: () => requireSession(),
  head: () => ({ meta: [{ title: "Workspace — Rybel Origin" }, { name: "robots", content: "noindex" }] }),
  component: () => <AppShell><Outlet /></AppShell>,
});
