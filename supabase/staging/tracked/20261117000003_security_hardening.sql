-- Rybel Origin: Stage 4 security hardening and development readiness
-- Migration: 0003_security_hardening.sql
-- Status: staged for controlled development-database testing only; not approved for live use.
-- Requires the unchanged Migrations 0001 and 0002. Does not replace either file.
-- Run as one transaction at READ COMMITTED. Never execute statement-by-statement.

begin;

-- S3-01: hosting default privileges must not expose internal functions.
-- Only explicitly granted permission helpers and lifecycle RPCs remain callable.
revoke all on function public.write_platform_audit(text, uuid, uuid, jsonb, uuid) from public, anon, authenticated, service_role;
revoke all on function public.lock_super_admin_role() from public, anon, authenticated, service_role;
revoke all on function public.assert_super_admin_remains(uuid) from public, anon, authenticated, service_role;
revoke all on function public.sync_platform_admin_flag(uuid) from public, anon, authenticated, service_role;
revoke all on function public.sync_platform_membership_user_flag() from public, anon, authenticated, service_role;
revoke all on function public.enforce_platform_admin_flag_projection() from public, anon, authenticated, service_role;
revoke all on function public.protect_system_platform_role() from public, anon, authenticated, service_role;
revoke all on function public.protect_system_platform_role_permissions() from public, anon, authenticated, service_role;
revoke all on function public.guard_platform_membership() from public, anon, authenticated, service_role;
revoke all on function public.prevent_platform_audit_mutation() from public, anon, authenticated, service_role;
revoke all on function public.is_platform_service_operator() from public, anon, authenticated, service_role;
revoke all on function public.can_operate_platform_memberships() from public, anon, authenticated, service_role;
revoke all on function public.is_active_branch_member(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.has_branch_permission(uuid, uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.is_branch_membership_owner(uuid) from public, anon, authenticated, service_role;
revoke all on function public.set_updated_at() from public, anon, authenticated, service_role;
revoke all on function public.bootstrap_platform_super_admin(uuid) from public, anon, authenticated;

-- S3-02: remove hosting default table privileges, including TRUNCATE, then restore
-- only intended reads. Membership and audit writes are owned by trusted procedures.
revoke all on table
  public.platform_roles, public.platform_permissions, public.platform_role_permissions,
  public.platform_memberships, public.platform_audit_logs,
  public.organisations, public.branches, public.users, public.roles, public.permissions,
  public.role_permissions, public.organisation_memberships, public.branch_memberships
from anon, authenticated;

grant select on
  public.platform_roles, public.platform_permissions, public.platform_role_permissions,
  public.platform_memberships, public.platform_audit_logs,
  public.organisations, public.branches, public.users, public.roles, public.permissions,
  public.role_permissions, public.organisation_memberships, public.branch_memberships
to authenticated;

revoke all on table public.platform_audit_logs from service_role;
grant select on table public.platform_audit_logs to service_role;
revoke truncate on table public.platform_memberships from service_role;

-- S3-07: pending self-assignment is removed, not merely restricted for super_admin.
-- SECURITY DEFINER invitation procedures can still insert as the function owner.
drop policy "Users create only their own invited membership" on public.platform_memberships;

create or replace function public.prevent_platform_truncate()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  raise exception 'TRUNCATE is prohibited on %', tg_table_name;
end;
$$;
revoke all on function public.prevent_platform_truncate() from public, anon, authenticated, service_role;

create trigger platform_audit_logs_no_truncate
before truncate on public.platform_audit_logs
for each statement execute function public.prevent_platform_truncate();

create trigger platform_memberships_no_truncate
before truncate on public.platform_memberships
for each statement execute function public.prevent_platform_truncate();

-- S3-08: a direct database/service operator is not an auth user. Store the verified
-- database session identity separately instead of asserting an arbitrary user UUID.
alter table public.platform_memberships add column revoked_by_operator text;

alter table public.platform_memberships
  drop constraint platform_memberships_lifecycle_integrity;
alter table public.platform_memberships
  add constraint platform_memberships_lifecycle_integrity check (
    (
      status = 'invited'
      and joined_at is null
      and last_activated_at is null
      and revoked_at is null
      and revoked_by is null
      and revoked_by_operator is null
    )
    or (
      status in ('active', 'suspended')
      and joined_at is not null
      and last_activated_at is not null
      and revoked_at is null
      and revoked_by is null
      and revoked_by_operator is null
    )
    or (
      status = 'revoked'
      and revoked_at is not null
      and (
        (revoked_by is not null and revoked_by_operator is null)
        or (
          revoked_by is null
          and revoked_by_operator is not null
          and length(btrim(revoked_by_operator)) > 0
        )
      )
    )
  );

create or replace function public.is_active_super_admin(_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select _user_id is not null and exists (
    select 1
    from public.platform_memberships m
    join public.platform_roles r on r.id = m.platform_role_id
    where m.user_id = _user_id
      and m.status = 'active'
      and r.key = 'super_admin'
  );
$$;
revoke all on function public.is_active_super_admin(uuid) from public, anon, authenticated, service_role;

-- S3-05: callers may resolve only their own permissions. A verified service operator
-- may resolve another user for trusted backend work. A null auth.uid() alone is not
-- an authorization bypass.
create or replace function public.has_platform_permission(_user_id uuid, _permission_key text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select _user_id is not null
    and (_user_id = auth.uid() or public.is_platform_service_operator())
    and exists (
      select 1
      from public.platform_memberships m
      join public.platform_role_permissions rp on rp.platform_role_id = m.platform_role_id
      join public.platform_permissions p on p.id = rp.platform_permission_id
      where m.user_id = _user_id
        and m.status = 'active'
        and p.key = _permission_key
    );
$$;

create or replace function public.is_active_organisation_member(_user_id uuid, _organisation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select _user_id is not null
    and (_user_id = auth.uid() or public.is_platform_service_operator())
    and exists (
      select 1
      from public.organisation_memberships m
      join public.organisations o on o.id = m.organisation_id
      where m.user_id = _user_id
        and m.organisation_id = _organisation_id
        and m.status = 'active'
        and o.status = 'active'
    );
$$;

create or replace function public.has_organisation_permission(
  _user_id uuid, _organisation_id uuid, _permission_key text
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select _user_id is not null
    and (_user_id = auth.uid() or public.is_platform_service_operator())
    and exists (
      select 1
      from public.organisation_memberships m
      join public.organisations o on o.id = m.organisation_id
      join public.role_permissions rp on rp.role_id = m.role_id
      join public.permissions p on p.id = rp.permission_id
      where m.user_id = _user_id
        and m.organisation_id = _organisation_id
        and m.status = 'active'
        and o.status = 'active'
        and p.key = _permission_key
    );
$$;

create or replace function public.has_branch_permission(
  _user_id uuid, _branch_id uuid, _permission_key text
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select _user_id is not null
    and (_user_id = auth.uid() or public.is_platform_service_operator())
    and exists (
      select 1
      from public.branch_memberships bm
      join public.organisation_memberships om
        on om.id = bm.organisation_membership_id
       and om.organisation_id = bm.organisation_id
      join public.organisations o on o.id = bm.organisation_id
      join public.branches b on b.id = bm.branch_id and b.organisation_id = bm.organisation_id
      join public.role_permissions rp on rp.role_id = bm.role_id
      join public.permissions p on p.id = rp.permission_id
      where om.user_id = _user_id
        and bm.branch_id = _branch_id
        and bm.status = 'active'
        and om.status = 'active'
        and o.status = 'active'
        and b.status = 'active'
        and p.key = _permission_key
    );
$$;

-- S3-04: PostgreSQL cannot refresh a REPEATABLE READ/SERIALIZABLE snapshot after
-- waiting for the role-row lock. Reject before mutation with a retryable, explicit
-- prerequisite error. The caller must roll back and retry the whole transaction at
-- READ COMMITTED; replaying one statement in the same transaction is unsafe.
create or replace function public.lock_super_admin_role()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception using
      errcode = '55000',
      message = 'Super-admin membership changes require READ COMMITTED isolation',
      hint = 'Roll back and retry the entire transaction at READ COMMITTED; do not retry only the failed statement.';
  end if;
  perform 1 from public.platform_roles where key = 'super_admin' for update;
end;
$$;

-- S3-03 and S3-07: one trigger covers every write path. Super-admin rows require a
-- verified service operator or an active super administrator. All inserts and updates
-- must come through trusted procedures; physical deletion remains service-only.
create or replace function public.guard_platform_membership()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  old_role_key text;
  new_role_key text;
  old_is_active_super boolean := false;
  new_is_active_super boolean := false;
  touches_super boolean := false;
  procedure_call boolean := coalesce(current_setting('rybel.platform_membership_procedure', true), 'off') = 'on';
  service_operator boolean := public.is_platform_service_operator();
begin
  if tg_op in ('UPDATE', 'DELETE') then
    select r.key into old_role_key from public.platform_roles r where r.id = old.platform_role_id;
    old_is_active_super := old.status = 'active' and old_role_key = 'super_admin';
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    select r.key into new_role_key from public.platform_roles r where r.id = new.platform_role_id;
    new_is_active_super := new.status = 'active' and new_role_key = 'super_admin';
  end if;
  touches_super := old_role_key = 'super_admin' or new_role_key = 'super_admin';

  if touches_super and not (service_operator or public.is_active_super_admin(auth.uid())) then
    raise exception 'Only a platform super administrator or service operator may manage super_admin memberships';
  end if;

  if tg_op = 'INSERT' then
    if not (procedure_call and public.can_operate_platform_memberships()) then
      raise exception 'Platform membership creation is restricted to trusted procedures';
    end if;
    if new.status <> 'invited' and not service_operator then
      raise exception 'Direct creation of non-invited platform memberships is restricted to service bootstrap';
    end if;
    if new_is_active_super then
      perform public.lock_super_admin_role();
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if not service_operator then
      raise exception 'Physical deletion of platform memberships is prohibited';
    end if;
    if old_is_active_super then
      perform public.assert_super_admin_remains(old.id);
    end if;
    return old;
  end if;

  if not (procedure_call and public.can_operate_platform_memberships()) then
    raise exception 'Platform membership changes are restricted to trusted procedures';
  end if;
  if old.status = 'revoked' then
    raise exception 'A revoked platform membership is terminal and cannot be changed';
  end if;
  if new.user_id <> old.user_id then
    raise exception 'A platform membership cannot be reassigned to another user';
  end if;

  if old_is_active_super and not (
    new_is_active_super
    and new.platform_role_id = old.platform_role_id
    and new.user_id = old.user_id
  ) then
    perform public.assert_super_admin_remains(old.id);
  elsif new_is_active_super and not old_is_active_super then
    perform public.lock_super_admin_role();
  end if;

  return new;
end;
$$;

-- S3-08: actor_id comes only from verified auth.uid(). Direct operators are recorded
-- as session_user in trusted metadata. The legacy _actor_id argument is never used as
-- the audit actor, and trusted fields override identically named metadata keys.
create or replace function public.write_platform_audit(
  _action text,
  _subject_id uuid,
  _target_user_id uuid,
  _metadata jsonb default '{}'::jsonb,
  _actor_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  verified_actor uuid := auth.uid();
  trusted_metadata jsonb;
begin
  if verified_actor is not null and _actor_id is not null and _actor_id <> verified_actor then
    raise exception 'The actor id cannot differ from the authenticated caller';
  end if;
  trusted_metadata := jsonb_build_object(
    'actor_source', case when verified_actor is not null then 'authenticated_user' else 'database_session' end,
    'operator_identity', case when verified_actor is null then session_user else null end
  );
  insert into public.platform_audit_logs(
    actor_id, action, subject_type, subject_id, target_user_id, metadata
  ) values (
    verified_actor,
    _action,
    'platform_membership',
    _subject_id,
    _target_user_id,
    coalesce(_metadata, '{}'::jsonb) || trusted_metadata
  );
end;
$$;

create or replace function public.invite_platform_membership(_user_id uuid, _role_key text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  membership_id uuid;
  role_id uuid;
begin
  if not public.can_operate_platform_memberships() then
    raise exception 'platform.memberships.manage is required';
  end if;
  if not exists (select 1 from public.users u where u.id = _user_id) then
    raise exception 'User profile does not exist';
  end if;
  select r.id into strict role_id from public.platform_roles r where r.key = _role_key;
  perform set_config('rybel.platform_membership_procedure', 'on', true);
  insert into public.platform_memberships(user_id, platform_role_id, status)
  values (_user_id, role_id, 'invited')
  returning id into membership_id;
  perform public.write_platform_audit(
    'platform_membership.invited', membership_id, _user_id,
    jsonb_build_object('role', _role_key)
  );
  return membership_id;
end;
$$;

create or replace function public.activate_platform_membership(_membership_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target uuid;
begin
  if not public.can_operate_platform_memberships() then
    raise exception 'platform.memberships.manage is required';
  end if;
  perform set_config('rybel.platform_membership_procedure', 'on', true);
  update public.platform_memberships m
  set status = 'active',
      joined_at = coalesce(m.joined_at, now()),
      last_activated_at = now(),
      revoked_at = null,
      revoked_by = null,
      revoked_by_operator = null
  where m.id = _membership_id and m.status in ('invited', 'suspended')
  returning m.user_id into target;
  if target is null then
    raise exception 'Membership is absent, already active, or terminally revoked';
  end if;
  perform public.write_platform_audit('platform_membership.activated', _membership_id, target);
  return _membership_id;
end;
$$;

create or replace function public.suspend_platform_membership(_membership_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target uuid;
begin
  if not public.can_operate_platform_memberships() then
    raise exception 'platform.memberships.manage is required';
  end if;
  perform set_config('rybel.platform_membership_procedure', 'on', true);
  update public.platform_memberships m
  set status = 'suspended'
  where m.id = _membership_id and m.status = 'active'
  returning m.user_id into target;
  if target is null then
    raise exception 'Only an active membership can be suspended';
  end if;
  perform public.write_platform_audit('platform_membership.suspended', _membership_id, target);
  return _membership_id;
end;
$$;

-- Audited role changes provide a real demotion path without direct table writes.
create or replace function public.change_platform_membership_role(_membership_id uuid, _role_key text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target uuid;
  old_role_key text;
  new_role_id uuid;
begin
  if not public.can_operate_platform_memberships() then
    raise exception 'platform.memberships.manage is required';
  end if;
  select r.key into old_role_key
  from public.platform_memberships m
  join public.platform_roles r on r.id = m.platform_role_id
  where m.id = _membership_id;
  if old_role_key is null then
    raise exception 'Membership does not exist';
  end if;
  select r.id into strict new_role_id from public.platform_roles r where r.key = _role_key;
  perform set_config('rybel.platform_membership_procedure', 'on', true);
  update public.platform_memberships m
  set platform_role_id = new_role_id
  where m.id = _membership_id and m.status <> 'revoked'
  returning m.user_id into target;
  if target is null then
    raise exception 'Membership is absent or terminally revoked';
  end if;
  perform public.write_platform_audit(
    'platform_membership.role_changed', _membership_id, target,
    jsonb_build_object('from_role', old_role_key, 'to_role', _role_key)
  );
  return _membership_id;
end;
$$;
revoke all on function public.change_platform_membership_role(uuid, text) from public, anon;
grant execute on function public.change_platform_membership_role(uuid, text) to authenticated, service_role;

create or replace function public.revoke_platform_membership(_membership_id uuid, _actor_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target uuid;
  actor uuid := auth.uid();
  operator_name text;
begin
  if not public.can_operate_platform_memberships() then
    raise exception 'platform.memberships.manage is required';
  end if;
  if actor is not null and _actor_id is not null and _actor_id <> actor then
    raise exception 'The actor id cannot differ from the authenticated caller';
  end if;
  if actor is not null and not exists (select 1 from public.users u where u.id = actor) then
    raise exception 'The authenticated operator profile does not exist';
  end if;
  if actor is null then
    if not public.is_platform_service_operator() then
      raise exception 'A verified authenticated user or service operator is required';
    end if;
    operator_name := session_user;
  end if;
  perform set_config('rybel.platform_membership_procedure', 'on', true);
  update public.platform_memberships m
  set status = 'revoked',
      revoked_at = now(),
      revoked_by = actor,
      revoked_by_operator = operator_name
  where m.id = _membership_id and m.status <> 'revoked'
  returning m.user_id into target;
  if target is null then
    raise exception 'Membership is absent or already terminally revoked';
  end if;
  perform public.write_platform_audit(
    'platform_membership.revoked', _membership_id, target, '{}'::jsonb, _actor_id
  );
  return _membership_id;
end;
$$;

-- S3-06: bootstrap is first-time-only and replay-safe. It never grants tenant access.
create or replace function public.bootstrap_platform_super_admin(_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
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
  select m.id into membership_id
  from public.platform_memberships m
  where m.user_id = _user_id
    and m.platform_role_id = super_role_id
    and m.status = 'active';
  if membership_id is not null then
    return membership_id;
  end if;
  if exists (
    select 1 from public.platform_memberships m
    where m.platform_role_id = super_role_id and m.status = 'active'
  ) then
    raise exception 'Platform already bootstrapped; use invite and activate procedures';
  end if;
  select m.id into membership_id
  from public.platform_memberships m
  where m.user_id = _user_id
    and m.platform_role_id = super_role_id
    and m.status <> 'revoked'
  limit 1;
  perform set_config('rybel.platform_membership_procedure', 'on', true);
  if membership_id is null then
    insert into public.platform_memberships(user_id, platform_role_id, status)
    values (_user_id, super_role_id, 'invited')
    returning id into membership_id;
    perform public.write_platform_audit(
      'platform_membership.invited', membership_id, _user_id,
      jsonb_build_object('role', 'super_admin', 'source', 'bootstrap')
    );
  end if;
  update public.platform_memberships m
  set status = 'active',
      joined_at = coalesce(m.joined_at, now()),
      last_activated_at = now(),
      revoked_at = null,
      revoked_by = null,
      revoked_by_operator = null
  where m.id = membership_id;
  perform public.write_platform_audit(
    'platform_membership.activated', membership_id, _user_id,
    jsonb_build_object('source', 'bootstrap')
  );
  return membership_id;
end;
$$;
grant execute on function public.bootstrap_platform_super_admin(uuid) to service_role;

create or replace function public.decommission_platform_account(_user_id uuid, _actor_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  operator_name text;
  revoked_count integer := 0;
begin
  if not public.can_operate_platform_memberships() then
    raise exception 'platform.memberships.manage is required';
  end if;
  if actor is not null and _actor_id is not null and _actor_id <> actor then
    raise exception 'The actor id cannot differ from the authenticated caller';
  end if;
  if actor is not null and not exists (select 1 from public.users u where u.id = actor) then
    raise exception 'The authenticated operator profile does not exist';
  end if;
  if actor is null then
    if not public.is_platform_service_operator() then
      raise exception 'A verified authenticated user or service operator is required';
    end if;
    operator_name := session_user;
  end if;
  perform set_config('rybel.platform_membership_procedure', 'on', true);
  update public.platform_memberships m
  set status = 'revoked',
      revoked_at = now(),
      revoked_by = actor,
      revoked_by_operator = operator_name
  where m.user_id = _user_id and m.status <> 'revoked';
  get diagnostics revoked_count = row_count;
  perform public.write_platform_audit(
    'platform_account.decommissioned', null, _user_id,
    jsonb_build_object('revoked_memberships', revoked_count), _actor_id
  );
  return revoked_count;
end;
$$;

-- S3-11: create only a product profile. Untrusted optional metadata is bounded and
-- never becomes a role, membership, permission or compatibility-flag input.
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  metadata jsonb := case
    when jsonb_typeof(new.raw_user_meta_data) = 'object' then new.raw_user_meta_data
    else '{}'::jsonb
  end;
begin
  insert into public.users(id, full_name, phone, email_display, avatar_url)
  values (
    new.id,
    left(nullif(btrim(metadata ->> 'full_name'), ''), 200),
    left(coalesce(nullif(btrim(new.phone), ''), nullif(btrim(metadata ->> 'phone'), '')), 50),
    new.email,
    left(nullif(btrim(metadata ->> 'avatar_url'), ''), 2048)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke all on function public.handle_new_auth_user() from public, anon, authenticated, service_role;

drop trigger if exists rybel_origin_create_profile on auth.users;
create trigger rybel_origin_create_profile
after insert on auth.users
for each row execute function public.handle_new_auth_user();

commit;
