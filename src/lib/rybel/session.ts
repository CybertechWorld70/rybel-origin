import { useSyncExternalStore } from "react";
import { personas } from "./data";
import { defaultContext, type Context } from "./access";
import type { Persona } from "./types";

// Demo session foundation. Swap for Supabase Auth once the backend and policies are verified.
export interface Session { personaId: string; ctx: Context; mfa: "not_configured" }
const KEY = "rybel.demo.session";
let cache: { raw: string | null; val: Session | null } = { raw: null, val: null };
function read(): Session | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem(KEY);
  if (raw !== cache.raw) { try { cache = { raw, val: raw ? JSON.parse(raw) : null }; } catch { cache = { raw, val: null }; } }
  return cache.val;
}
const subs = new Set<() => void>();
function write(s: Session | null) { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); subs.forEach((f) => f()); }
export const getSession = read;
export function signIn(personaId: string) { const p = personas.find((x) => x.id === personaId)!; write({ personaId, ctx: defaultContext(p), mfa: "not_configured" }); }
export function signOut() { write(null); }
export function setContext(ctx: Context) { const s = read(); if (s) write({ ...s, ctx }); }
export function getPersona(s: Session | null): Persona | null { return s ? personas.find((p) => p.id === s.personaId) ?? null : null; }
export function useSession() {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, read, () => null);
}
