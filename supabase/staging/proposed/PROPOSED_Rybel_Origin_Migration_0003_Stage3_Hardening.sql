-- PROPOSED — NOT APPROVED. Rybel Origin Stage 3 hardening, applied AFTER Migration 0002.
-- Review only. Do not execute against any live project until explicitly approved.
-- Does not modify Migration 0001 or Migration 0002; every change is additive or
-- a CREATE OR REPLACE of a 0002 function. Single transaction: all-or-nothing.

begin;

-- S3-01 (Critical): close hosting default privileges on internal functions.
-- Only functions referenced directly by RLS policies or intended RPCs stay callable.
revoke execute on function public.write_platform_audit(text, uuid, uuid, jsonb, uuid) from authenticated, anon, public;
revoke execute on function public.lock_super_admin_role() from authenticated, anon, public;
revoke execute on function public.assert_super_admin_remains(uuid) from authenticated, anon, public;
revoke execute on function public.sync_platform_admin_flag(uuid) from authenticated, anon, public;
revoke execute on function public.sync_platform_membership_user_flag() from authenticated, anon, public;
revoke execute on function public.enforce_platform_admin_flag_projection() from authenticated, anon, public;
revoke execute on function public.protect_system_platform_role() from authenticated, anon, public;
revoke execute on function public.protect_system_platform_role_permissions() from authenticated, anon, public;
revoke execute on function public.guard_platform_membership() from authenticated, anon, public;
revoke execute on function public.prevent_platform_audit_mutation() from authenticated, anon, public;
revoke execute on function public.is_platform_service_operator() from authenticated, anon, public;
revoke execute on function public.can_operate_platform_memberships() from authenticated, anon, public;
revoke execute on function public.is_active_branch_member(uuid, uuid) from authenticated, anon, public;
revoke execute on function public.has_branch_permission(uuid, uuid, text) from authenticated, anon, public;
revoke execute on function public.is_branch_membership_owner(uuid) from authenticated, anon, public;
revoke execute on function public.bootstrap_platform_super_admin(uuid) from authenticated, anon, public;
revoke execute on function public.set_updated_at() from authenticated, anon, public;

-- S3-02 (High): remove default table privileges (incl. TRUNCATE, which bypasses RLS
-- and row triggers), then re-grant only what Migration 0002 intended.
revoke all on table
  public.platform_roles, public.platform_permissions, public.platform_role_permissions,
  public.platform_memberships, public.platform_audit_logs,
  public.organisations, public.branches, public.users, public.roles, public.permissions,
  public.role_permissions, public.organisation_memberships, public.branch_memberships
from anon, authenticated;
grant select on
  public.platform_roles, public.platform_permissions, public.platform_role_permissions,
  public.platform_audit_logs,
  public.organisations, public.branches, public.users, public.roles, public.permissions,
  public.role_permissions, public.organisation_memberships, public.branch_memberships
to authenticated;
grant select, insert on public.platform_memberships to authenticated;
revoke truncate on public.platform_audit_logs, public.platform_memberships from service_role;

create or replace function public.prevent_platform_truncate()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  raise exception 'TRUNCATE is prohibited on %', tg_table_name;
end;
$$;
revoke execute on function public.prevent_platform_truncate() from authenticated, anon, public;
create trigger platform_audit_logs_no_truncate before truncate on public.platform_audit_logs
  for each statement execute function public.prevent_platform_truncate();
create trigger platform_memberships_no_truncate before truncate on public.platform_memberships
  for each statement execute function public.prevent_platform_truncate();

-- S3-03 (Critical): only a service operator or an active super administrator may
-- create, change or remove a super_admin membership. Enforced in a trigger so every
-- path (procedures, self-invite inserts, decommission) is covered.
create or replace function public.is_active_super_admin(_user_id uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select _user_id is not null and exists (
    select 1 from public.platform_memberships m
    join public.platform_roles r on r.id = m.platform_role_id
    where m.user_id = _user_id and m.status = 'active' and r.key = 'super_admin');
$$;
revoke execute on function public.is_active_super_admin(uuid) from authenticated, anon, public;

create or replace function public.guard_super_admin_scope()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  touches_super boolean;
begin
  select exists (
    select 1 from public.platform_roles r
    where r.key = 'super_admin'
      and r.id in (
        case when tg_op <> 'INSERT' then old.platform_role_id end,
        case when tg_op <> 'DELETE' then new.platform_role_id end)
  ) into touches_super;
  if touches_super and not (public.is_platform_service_operator() or public.is_active_super_admin(auth.uid())) then
    raise exception 'Only a platform super administrator may manage super_admin memberships';
  end if;
  return coalesce(new, old);
end;
$$;
revoke execute on function public.guard_super_admin_scope() from authenticated, anon, public;
create trigger platform_memberships_guard_super_scope
before insert or update or delete on public.platform_memberships
for each row execute function public.guard_super_admin_scope();

-- S3-04 (High): the row lock only protects the final super admin under READ COMMITTED.
-- Under REPEATABLE READ / SERIALIZABLE the post-lock check reads a stale snapshot.
create or replace function public.lock_super_admin_role()
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Super-admin membership changes require READ COMMITTED isolation';
  end if;
  perform 1 from public.platform_roles where key = 'super_admin' for update;
end;
$$;
revoke execute on function public.lock_super_admin_role() from authenticated, anon, public;

-- S3-05 (Medium): permission helpers may only be asked about the caller.
create or replace function public.has_platform_permission(_user_id uuid, _permission_key text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select _user_id is not null
    and (_user_id = auth.uid() or public.is_platform_service_operator() or auth.uid() is null)
    and exists (
      select 1 from public.platform_memberships m
      join public.platform_role_permissions rp on rp.platform_role_id = m.platform_role_id
      join public.platform_permissions p on p.id = rp.platform_permission_id
      where m.user_id = _user_id and m.status = 'active' and p.key = _permission_key);
$$;
create or replace function public.is_active_organisation_member(_user_id uuid, _organisation_id uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select (_user_id = auth.uid() or public.is_platform_service_operator() or auth.uid() is null)
    and exists (
      select 1 from public.organisation_memberships m
      join public.organisations o on o.id = m.organisation_id
      where m.user_id = _user_id and m.organisation_id = _organisation_id
        and m.status = 'active' and o.status = 'active');
$$;
create or replace function public.has_organisation_permission(_user_id uuid, _organisation_id uuid, _permission_key text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select (_user_id = auth.uid() or public.is_platform_service_operator() or auth.uid() is null)
    and exists (
      select 1 from public.organisation_memberships m
      join public.organisations o on o.id = m.organisation_id
      join public.role_permissions rp on rp.role_id = m.role_id
      join public.permissions p on p.id = rp.permission_id
      where m.user_id = _user_id and m.organisation_id = _organisation_id
        and m.status = 'active' and o.status = 'active' and p.key = _permission_key);
$$;

-- S3-06 (Medium): bootstrap is first-time only and replay-safe.
create or replace function public.bootstrap_platform_super_admin(_user_id uuid)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  membership_id uuid;
  super_role_id uuid;
begin
  if not public.is_platform_service_operator() then
    raise exception 'Bootstrap requires a service operator';
  end if;
  if not exists (select 1 from public.users u where u.id = _user_id) then
    raise exception 'User profile does not exist';
  end if;
  select r.id into strict super_role_id from public.platform_roles r where r.key = 'super_admin';
  perform public.lock_super_admin_role();
  select m.id into membership_id from public.platform_memberships m
  where m.user_id = _user_id and m.platform_role_id = super_role_id and m.status = 'active';
  if membership_id is not null then
    return membership_id; -- replay: no state change, no duplicate audit
  end if;
  if exists (select 1 from public.platform_memberships m
             where m.platform_role_id = super_role_id and m.status = 'active') then
    raise exception 'Platform already bootstrapped; use invite and activate procedures';
  end if;
  select m.id into membership_id from public.platform_memberships m
  where m.user_id = _user_id and m.platform_role_id = super_role_id and m.status <> 'revoked' limit 1;
  if membership_id is null then
    insert into public.platform_memberships(user_id, platform_role_id, status)
    values (_user_id, super_role_id, 'invited') returning id into membership_id;
    perform public.write_platform_audit('platform_membership.invited', membership_id, _user_id,
      jsonb_build_object('role', 'super_admin', 'source', 'bootstrap'));
  end if;
  perform set_config('rybel.platform_membership_procedure', 'on', true);
  update public.platform_memberships m
  set status = 'active', joined_at = coalesce(m.joined_at, now()), last_activated_at = now(),
      revoked_at = null, revoked_by = null
  where m.id = membership_id;
  perform public.write_platform_audit('platform_membership.activated', membership_id, _user_id,
    jsonb_build_object('source', 'bootstrap'));
  return membership_id;
end;
$$;
revoke execute on function public.bootstrap_platform_super_admin(uuid) from authenticated, anon, public;
grant execute on function public.bootstrap_platform_super_admin(uuid) to service_role;

commit;
