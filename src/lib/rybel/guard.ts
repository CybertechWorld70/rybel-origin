import { redirect } from "@tanstack/react-router";
import { getPersona, getSession } from "./session";
export const viewSearch = (s: Record<string, unknown>) => ({ view: typeof s["view"] === "string" ? s["view"] : "home" });
export function requireSession() {
  const s = getSession(); if (!s || !getPersona(s)) throw redirect({ to: "/auth" });
}
