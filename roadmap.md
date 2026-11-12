# Rybel Origin

## Stage 1 — approved
- [x] Design system, responsive shell, routes and synthetic workspaces
- [x] Migration 0001 staged byte-for-byte unchanged
- [x] Access-rule and currency tests

## Stage 2 — database foundation and access control
- [x] Preserve Migration 0001 and its notes; stage Migration 0002 without executing it against a live project
- [x] Add separate platform roles, permissions, memberships and append-only audit logs
- [x] Add restrictive RLS, trusted procedures, lifecycle integrity and super-admin lockout protection
- [x] Add exact system-role seeds and bootstrap/decommission operator scripts
- [x] Add typed Supabase boundaries for Migration 0001 + 0002
- [x] Separate platform and tenant/branch evaluation for live auth and demo personas
- [x] Test authorization rules and Migration 0002 behavior; verify Migration 0001 checksum
