-- Rybel Origin operator procedure: terminally revoke every open platform membership.
-- Tenant and branch memberships are deliberately untouched. Rows and audit history remain.
-- The transaction fails if the target is the final active super administrator.
-- Required psql variables: target_user_id and actor_user_id (existing user UUIDs).
-- Example:
--   psql "$DATABASE_URL" \
--     -v target_user_id=00000000-0000-0000-0000-000000000000 \
--     -v actor_user_id=00000000-0000-0000-0000-000000000001 \
--     -f supabase/staging/decommission_platform_account.sql
\set ON_ERROR_STOP on
\if :{?target_user_id}
\else
  \echo 'Missing required variable: target_user_id'
  \quit 1
\endif
\if :{?actor_user_id}
\else
  \echo 'Missing required variable: actor_user_id'
  \quit 1
\endif

begin;

select public.decommission_platform_account(
  :'target_user_id'::uuid,
  :'actor_user_id'::uuid
);

commit;
