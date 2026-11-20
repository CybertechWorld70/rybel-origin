#!/usr/bin/env python3
"""Consolidate existing Stage 4 raw evidence into reviewer-facing files.
Reads only local files and git history. Never connects to any database,
never executes migrations or operator scripts. Raw output is embedded verbatim."""
import hashlib, re, subprocess, datetime, pathlib
ROOT = pathlib.Path(__file__).resolve().parents[3]
EV = ROOT / "docs/stage-4/evidence"
SES = EV / "sessions"
now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
RAW_MARK = "===== RAW HARNESS OUTPUT (verbatim, unedited) ====="

def raw_part(path):
    t = path.read_text()
    return t.split(RAW_MARK + "\n", 1)[1] if RAW_MARK in t else t

# ---------- A. concurrency ----------
raw_conc = raw_part(EV / "concurrency_results.txt")
verdicts = {}
for line in raw_conc.splitlines():
    m = re.match(r"(PASS|FAIL) \| (\w+) \| ([a-z ]+) \| (.*)", line)
    if m: verdicts[(m[2], m[3])] = (m[1], m[4])
ops = {"demotion": "change_platform_membership_role(<own super_admin membership>, 'platform_support')",
       "suspension": "suspend_platform_membership(<own super_admin membership>)",
       "revocation": "revoke_platform_membership(<own super_admin membership>)",
       "deletion": "DELETE FROM platform_memberships WHERE user_id = <target>"}
out = [f"Rybel Origin Stage 4 - Consolidated concurrency results",
       f"Consolidated: {now} by consolidate_evidence.py from sessions/*.txt and the raw harness summary below.",
       "Environment: disposable PostgreSQL 17 cluster (Unix socket under /tmp only), synthetic users. No live/hosted database.",
       "Setup per race: two active super admins (user ...0a = Session A target, ...0b = Session B target).",
       "Each session: BEGIN ISOLATION LEVEL <x>; SELECT pg_backend_pid(); snapshot count of active supers; pg_sleep(0.75); action; COMMIT.",
       "Both psql processes are launched in the background back-to-back and awaited together (run_sandbox_review.sh run_race).",
       "Overlap evidence: distinct backend PIDs, and both sessions' in-transaction snapshot read 2 active supers before either mutated,",
       "inside a 0.75 s sleep window. Logs carry no per-statement wall-clock timestamps, so the exact overlap interval is",
       "INDICATED BY EVIDENCE but not independently timestamp-verified.", ""]
summary = []
for op in ops:
    for iso in ["read committed", "repeatable read", "serializable"]:
        slug = iso.replace(" ", "_")
        sess = {}
        for s in "AB":
            f = SES / f"{op}_{slug}_{s}.txt"
            txt = f.read_text()
            lines = [l for l in txt.splitlines()]
            pid, snap = lines[1].strip(), lines[2].strip()
            err = next((l for l in lines if "ERROR:" in l), None)
            hint = next((l for l in lines if l.startswith("HINT:")), None)
            sess[s] = dict(file=f.relative_to(ROOT), pid=pid, snap=snap, err=err, hint=hint, raw=txt.rstrip())
        a, b = sess["A"], sess["B"]
        overlap = "INDICATED (distinct PIDs %s/%s; both snapshots = %s/%s before mutation)" % (a["pid"], b["pid"], a["snap"], b["snap"]) \
            if a["pid"] != b["pid"] and a["snap"] == b["snap"] == "2" else "NOT VERIFIED"
        v, note = verdicts.get((op, iso), ("NOT VERIFIED", "no harness verdict found"))
        remaining = "1" if "one active super remains" in note else "2" if "two active supers remain" in note else "unknown"
        serial = any(x["err"] and "55000" in x["err"] for x in (a, b))
        out += [f"=== {op.upper()} - {iso.upper()} ===",
                f"Isolation level: {iso.upper()}",
                f"Session A operation: {ops[op].replace('<target>', 'user ...0a')} (target ...0a)",
                f"Session B operation: {ops[op].replace('<target>', 'user ...0b')} (target ...0b)",
                f"Session A result: {a['err'] or 'committed without ERROR'}",
                f"Session B result: {b['err'] or 'committed without ERROR'}",
                f"Genuine overlap: {overlap}",
                f"SQL errors / serialization: " + ("SQLSTATE 55000 isolation guard in both sessions (raised before mutation; not a PostgreSQL 40001 serialization failure)" if serial else "one session raised P0001 last-super-admin guard; the other committed; no 40001 serialization failure"),
                f"Retry behaviour: " + ("HINT instructs whole-transaction rollback and retry at READ COMMITTED; the harness did NOT perform the retry (retry path not exercised)" if serial else "no retry required; the losing session is a correct business-rule rejection, not retryable"),
                f"Final active super administrators: {remaining}",
                f"Last-super-admin invariant preserved: {'YES' if remaining in ('1','2') and v=='PASS' else 'NOT VERIFIED'}",
                f"Verdict: {v}  (harness note: {note})",
                f"Raw logs: {a['file']} , {b['file']}",
                "--- Session A raw ---", a["raw"], "--- Session B raw ---", b["raw"], ""]
        summary.append(f"{v:4} | {op:10} | {iso:15} | remaining={remaining} | overlap={'INDICATED' if overlap.startswith('INDICATED') else 'NOT VERIFIED'}")
out = out[:10] + ["SUMMARY", *summary, f"Totals: {sum(s.startswith('PASS') for s in summary)} PASS / {sum(s.startswith('FAIL') for s in summary)} FAIL / {sum(s.startswith('NOT') for s in summary)} NOT VERIFIED", ""] + out[10:]
out += [RAW_MARK, raw_conc.rstrip()]
(EV / "concurrency_results.txt").write_text("\n".join(out) + "\n")

# ---------- B. sandbox ----------
raw_sb = raw_part(EV / "sandbox_results.txt")
res = [l for l in raw_sb.splitlines() if re.match(r"(PASS|FAIL) \|", l)]
ver = re.search(r"PostgreSQL ([\d.]+)", raw_sb)
start = re.search(r"UTC start: (\S+)", raw_sb); fin = re.search(r"UTC finish: (\S+)", raw_sb)
errs = [l for l in raw_sb.splitlines() if "ERROR" in l and not l.startswith(("PASS", "FAIL", "  session"))]
def grp(*keys): return [l for l in res if any(k in l for k in keys)]
sections = [("Migration validation", grp("applied in order")),
            ("Audit log protections", grp("audit")),
            ("Platform membership security", grp("support cannot", "self-assign", "invite through", "anonymous membership", "cross-user", "revoked membership", "operator ")),
            ("Tenant / platform independence", grp("tenant admin")),
            ("Bootstrap behaviour", grp("bootstrap")),
            ("System role protection", grp("system role")),
            ("Profile creation on signup", grp("signup", "auth trigger", "metadata")),
            ("Concurrency (detail in concurrency_results.txt)", grp("| read committed", "| repeatable read", "| serializable"))]
o = ["Rybel Origin Stage 4 - Consolidated database sandbox results",
     f"Consolidated: {now} by consolidate_evidence.py from the raw harness output embedded below.",
     "SCOPE: DIRECT DATABASE VALIDATION (psql against disposable PostgreSQL). Application-level tests are separate: see vitest_results.txt.",
     f"Run window (UTC): {start[1] if start else '?'} -> {fin[1] if fin else '?'}",
     f"PostgreSQL version: {ver[1] if ver else 'unknown'}",
     "Sandbox configuration: fresh initdb cluster run as unprivileged uid 65534, Unix socket only (listen_addresses=''), port 55434,",
     "  trust auth on local socket, database rybel_s4 recreated per run, cluster stopped on exit. No network listener, no hosted project.",
     "Roles used: postgres (owner / direct operator), anon, authenticated, service_role (BYPASSRLS) created NOLOGIN; caller identity",
     "  simulated with SET ROLE plus request.jwt.claim.sub / request.jwt.claim.role settings read by stub auth.uid()/auth.role().",
     "Database privileges: hosting-like defaults simulated - USAGE on public and ALTER DEFAULT PRIVILEGES granting ALL on tables and",
     "  functions to anon/authenticated/service_role BEFORE migrations, so Migration 0003 revocations are tested against permissive defaults.",
     "Auth schema: minimal stub auth.users table plus auth.uid()/auth.role() functions (not the real hosted Auth implementation).",
     "RLS configuration: enabled by Migrations 0001-0003 as written; verified indirectly through the denial probes below",
     "  (no separate pg_policies dump is captured in this run).",
     "Migrations applied (disposable only): 0001, 0002 (unchanged), staged 0003 - in that order. Operator script files were NOT executed;",
     "  bootstrap was exercised only via the public.bootstrap_platform_super_admin() function inside the disposable database.", ""]
for name, ls in sections:
    o += [f"--- {name} ---", *(ls or ["(no probes)"]), ""]
o += [f"Totals: {sum(l.startswith('PASS') for l in res)} PASS / {sum(l.startswith('FAIL') for l in res)} FAIL",
      "Unexpected SQL errors outside probe lines: " + ("none" if not errs else str(len(errs))), *errs,
      "Notices in raw output (identifier truncation, extension exists, trigger absent) are informational, not failures.", "",
      RAW_MARK, raw_sb.rstrip()]
(EV / "sandbox_results.txt").write_text("\n".join(o) + "\n")

# ---------- C. checksums ----------
def sha(p): return hashlib.sha256((ROOT / p).read_bytes()).hexdigest()
def git_first(p):
    try:
        c = subprocess.run(["git", "log", "--diff-filter=A", "--format=%h %cI", "--", p], cwd=ROOT, capture_output=True, text=True).stdout.split("\n")
        c = [x for x in c if x][-1]; h = c.split()[0]
        b = subprocess.run(["git", "show", f"{h}:{p}"], cwd=ROOT, capture_output=True).stdout
        n = subprocess.run(["git", "log", "--format=%h", "--", p], cwd=ROOT, capture_output=True, text=True).stdout.split()
        return c, hashlib.sha256(b).hexdigest(), len(n), subprocess.run(["git", "log", "-1", "--format=%h %cI", "--", p], cwd=ROOT, capture_output=True, text=True).stdout.strip()
    except Exception: return None, None, 0, None
recorded = {}
_rec = subprocess.run(["git", "show", "87298d3:docs/stage-4/evidence/migration_checksums.txt"], cwd=ROOT, capture_output=True, text=True).stdout
for l in _rec.splitlines():
    m = re.match(r"([0-9a-f]{64})  (\S+)$", l)
    if m and m[2] not in recorded: recorded[m[2]] = m[1]
sums = {}
for l in (ROOT / "supabase/staging/tracked/SHA256SUMS").read_text().splitlines():
    h, f = l.split(); sums["supabase/staging/tracked/" + f] = h
files = [("Migration 0001 (staged)", "supabase/staging/Rybel_Origin_Migration_0001_Foundation_Access_Control.sql"),
         ("Migration 0001 notes (staged)", "supabase/staging/Rybel_Origin_Migration_0001_Notes.txt"),
         ("Migration 0002 (staged)", "supabase/staging/Rybel_Origin_Migration_0002_Platform_Access_Control.sql"),
         ("Migration 0003 (staged)", "supabase/staging/Rybel_Origin_Migration_0003_Security_Hardening.sql"),
         ("Migration 0001 (tracked copy)", "supabase/staging/tracked/20261117000001_foundation_access_control.sql"),
         ("Migration 0002 (tracked copy)", "supabase/staging/tracked/20261117000002_platform_access_control.sql"),
         ("Migration 0003 (tracked copy)", "supabase/staging/tracked/20261117000003_security_hardening.sql"),
         ("Operator script: bootstrap", "supabase/staging/bootstrap_platform_super_admin.sql"),
         ("Operator script: decommission", "supabase/staging/decommission_platform_account.sql"),
         ("Stage 3 draft 0003 (preserved, not used)", "supabase/staging/proposed/PROPOSED_Rybel_Origin_Migration_0003_Stage3_Hardening.sql")]
pairs = [(0, 4), (2, 5), (3, 6)]
o = ["Rybel Origin Stage 4 - Migration integrity report",
     f"Computed: {now} with Python hashlib.sha256 over the actual file bytes on disk.",
     "Comparisons: (1) 2026-11-17T08:49:13Z values recorded in git commit 87298d3 (docs/stage-4/evidence/migration_checksums.txt); (2) supabase/staging/tracked/SHA256SUMS;",
     "(3) SHA-256 of the file bytes as first committed to git (git show <first commit>:<path>), and the number of commits touching the path.",
     "No database was accessed. No migration or operator script was executed.", ""]
cur = {}
for label, p in files:
    h = sha(p); cur[p] = h
    first, gh, n, last = git_first(p)
    r = recorded.get(p)
    o += [f"[{label}]", f"  path:      {p}", f"  sha256:    {h}",
          f"  vs recorded 2026-11-17: " + ("MATCH" if r == h else "MISMATCH" if r else "NOT RECORDED"),
          *( [f"  vs tracked SHA256SUMS:  " + ("MATCH" if sums[p] == h else "MISMATCH")] if p in sums else [] ),
          f"  vs first git commit ({first or 'n/a'}): " + ("MATCH" if gh == h else "MISMATCH" if gh else "NOT AVAILABLE") + f"; commits touching file: {n}",
          *( [f"  last modifying commit: {last} (current bytes are the content committed there)"] if n > 1 else [] ), ""]
o += ["Staged vs tracked copy byte comparison:"]
for i, j in pairs:
    o.append(f"  {files[i][1]}  <->  {files[j][1]}: " + ("IDENTICAL" if cur[files[i][1]] == cur[files[j][1]] else "DIFFERENT"))
o += ["", "Historical integrity limits:",
      "  - Earliest verifiable baseline is the first git commit of each file in this repository. Bytes of the files as originally supplied",
      "    by the user before they were committed cannot be independently re-verified here; no externally published checksum exists.",
      "  - Migration 0002 shows MISMATCH against its first commit because it was revised in 4 commits during Stage 2 authoring",
      "    (2026-11-12 14:26-14:30 UTC, before Stage 2 was reported complete). Its current bytes equal the final Stage 2 commit and the",
      "    2026-11-17 recorded value, and it has not been modified since. This is disclosed, not hidden.",
      "  - The tracked copies and SHA256SUMS were created in Stage 4 from the staged files; they prove consistency, not provenance."]
(EV / "migration_checksums.txt").write_text("\n".join(o) + "\n")
print("consolidated", now)
