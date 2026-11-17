# Timestamped migration artifacts — staged, not active

These three files are byte-identical copies of the canonical staged migrations. They are ordered for a future approved migration workflow:

1. `20261117000001_foundation_access_control.sql`
2. `20261117000002_platform_access_control.sql`
3. `20261117000003_security_hardening.sql`

No file in this directory has been applied to a live project. This directory is not an active `supabase/migrations/` directory and does not itself record an applied migration. When a dedicated development project is approved, promote these exact files through the approved migration workflow so its migration history records versions `20261117000001` through `20261117000003`.

Apply this sequence once. Do not also apply the canonical files or the Stage 3 proposed draft to the same database. `SHA256SUMS` detects accidental divergence between these copies and the reviewed artifacts; the full source-to-copy hashes are in `docs/stage-4/evidence/migration_checksums.txt`.
