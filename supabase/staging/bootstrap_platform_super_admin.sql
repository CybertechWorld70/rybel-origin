-- Rybel Origin operator procedure: bootstrap the first platform super administrator.
-- Run only as a trusted database/service operator, never from browser code.
-- Required psql variable: target_user_id (an existing auth.users UUID).
-- Example:
--   psql "$DATABASE_URL" -v target_user_id=00000000-0000-0000-0000-000000000000 \
--     -f supabase/staging/bootstrap_platform_super_admin.sql
\set ON_ERROR_STOP on
\if :{?target_user_id}
\else
  \echo 'Missing required variable: target_user_id'
  \quit 1
\endif

begin;

-- Ensure the application profile exists without changing any tenant membership.
insert into public.users (id, email_display)
select u.id, u.email
from auth.users u
where u.id = :'target_user_id'::uuid
on conflict (id) do nothing;

do $operator$
begin
  if not exists (select 1 from public.users where id = :'target_user_id'::uuid) then
    raise exception 'No auth user exists for target_user_id';
  end if;
end
$operator$;

select public.bootstrap_platform_super_admin(:'target_user_id'::uuid);

commit;
