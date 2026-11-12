import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./types";

const url = import.meta.env["VITE_SUPABASE_URL"] as string | undefined;
const publishableKey = (import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ?? import.meta.env["VITE_SUPABASE_ANON_KEY"]) as string | undefined;

export const isSupabaseConfigured = Boolean(url && publishableKey);
export type RybelSupabaseClient = SupabaseClient<Database>;

let instance: RybelSupabaseClient | null = null;

/** Returns null in the self-contained demo; live mode requires public Supabase env vars. */
export function getSupabaseClient(): RybelSupabaseClient | null {
  if (!url || !publishableKey || typeof window === "undefined") return null;
  instance ??= createClient<Database>(url, publishableKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  return instance;
}
