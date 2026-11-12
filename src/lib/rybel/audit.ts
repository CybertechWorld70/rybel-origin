// Client-side demonstration audit trail. Append-only in this UI only — NOT immutable or backend-enforced.
export interface AuditEvent { id: string; at: string; actor: string; role: string; organisationId: string | null; branchId: string | null; action: string; subject: string; detail?: string }
const KEY = "rybel.demo.audit";
export function readAudit(): AuditEvent[] {
  if (typeof window === "undefined") return [];
  try { return JSON.parse(localStorage.getItem(KEY) ?? "[]"); } catch { return []; }
}
export function recordAudit(e: Omit<AuditEvent, "id" | "at">): AuditEvent {
  const ev = { ...e, id: crypto.randomUUID(), at: new Date().toISOString() };
  localStorage.setItem(KEY, JSON.stringify([ev, ...readAudit()].slice(0, 200)));
  window.dispatchEvent(new Event("rybel-audit"));
  return ev;
}
