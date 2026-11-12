# Rybel Origin

## Stage 1 — approved
- [x] Design system, responsive shell, routes and synthetic workspaces
- [x] Migration 0001 staged byte-for-byte unchanged
- [x] Access-rule and currency tests

## Stage 2 — database foundation and access control
- [ ] Preserve Migration 0001 and its notes; stage Migration 0002 without executing it against a live project
- [ ] Add separate platform roles, permissions, memberships and append-only audit logs
- [ ] Add restrictive RLS, trusted procedures, lifecycle integrity and super-admin lockout protection
- [ ] Add exact system-role seeds and bootstrap/decommission operator scripts
- [ ] Add typed Supabase boundaries for Migration 0001 + 0002
- [ ] Separate platform and tenant/branch evaluation for live auth and demo personas
- [ ] Test authorization rules and Migration 0002 behavior; verify Migration 0001 checksum
