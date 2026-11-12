import { redirect } from "@tanstack/react-router";
import { getPersona, getSession, sessionReady } from "./session";
export const viewSearch = (s: Record<string, unknown>) => ({ view: typeof s["view"] === "string" ? s["view"] : "home" });
export async function requireSession() {
  await sessionReady();
  const s = getSession(); if (!s || !getPersona(s)) throw redirect({ to: "/auth" });
}
