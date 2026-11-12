-- Rybel Origin: dedicated platform access control and tenant RLS baseline
-- Migration: 0002_platform_access_control.sql
-- Status: staged for review and isolated testing; not for production without approval.
-- Requires Migration 0001 and Supabase Auth. Does not replace or alter that file.

begin;

create extension if not exists pgcrypto;

create type public.platform_membership_status as enum (
  'invited', 'active', 'suspended', 'revoked'
);

-- Platform access is deliberately separate from public.roles and tenant memberships.
create table public.platform_roles (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  name text not null,
  description text,
  is_system_role boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint platform_roles_key_format check (key ~ '^[a-z][a-z0-9_]*$'),
  constraint platform_roles_name_not_blank check (length(trim(name)) > 0)
);

grant select on public.platform_roles to authenticated;
grant all on public.platform_roles to service_role;
alter table public.platform_roles enable row level security;

create table public.platform_permissions (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  description text,
  created_at timestamptz not null default now(),
  constraint platform_permissions_key_format
    check (key ~ '^platform\.[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$')
);

grant select on public.platform_permissions to authenticated;
grant all on public.platform_permissions to service_role;
alter table public.platform_permissions enable row level security;

create table public.platform_role_permissions (
  platform_role_id uuid not null references public.platform_roles(id) on delete restrict,
  platform_permission_id uuid not null references public.platform_permissions(id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (platform_role_id, platform_permission_id)
);

grant select on public.platform_role_permissions to authenticated;
grant all on public.platform_role_permissions to service_role;
alter table public.platform_role_permissions enable row level security;

create table public.platform_memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete restrict,
  platform_role_id uuid not null references public.platform_roles(id) on delete restrict,
  status public.platform_membership_status not null default 'invited',
  invited_at timestamptz not null default now(),
  joined_at timestamptz,
  last_activated_at timestamptz,
  revoked_at timestamptz,
  revoked_by uuid references public.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint platform_memberships_lifecycle_integrity check (
    (
      status = 'invited'
      and joined_at is null
      and last_activated_at is null
      and revoked_at is null
      and revoked_by is null
    )
    or (
      status in ('active', 'suspended')
      and joined_at is not null
      and last_activated_at is not null
      and revoked_at is null
      and revoked_by is null
    )
    or (
      status = 'revoked'
      and revoked_at is not null
      and revoked_by is not null
      and (status <> 'active')
    )
  )
);

-- Revocation is terminal for a row, but a later, separate invitation may be created.
create unique index platform_memberships_one_open_role_idx
  on public.platform_memberships(user_id, platform_role_id)
  where status <> 'revoked';
create index platform_memberships_role_status_idx
  on public.platform_memberships(platform_role_id, status);
create index platform_memberships_user_status_idx
  on public.platform_memberships(user_id, status);

grant select, insert on public.platform_memberships to authenticated;
grant all on public.platform_memberships to service_role;
alter table public.platform_memberships enable row level security;

create table public.platform_audit_logs (
  id uuid primary key default gen_random_uuid(),
  occurred_at timestamptz not null default now(),
  -- Intentionally no foreign key: deleting or changing a user must never rewrite history.
  actor_id uuid,
  action text not null,
  subject_type text not null,
  subject_id uuid,
  target_user_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  constraint platform_audit_action_not_blank check (length(trim(action)) > 0),
  constraint platform_audit_subject_not_blank check (length(trim(subject_type)) > 0),
  constraint platform_audit_metadata_object check (jsonb_typeof(metadata) = 'object')
);

create index platform_audit_logs_occurred_idx on public.platform_audit_logs(occurred_at desc);
create index platform_audit_logs_actor_idx on public.platform_audit_logs(actor_id, occurred_at desc);
create index platform_audit_logs_target_idx on public.platform_audit_logs(target_user_id, occurred_at desc);

grant select on public.platform_audit_logs to authenticated;
grant all on public.platform_audit_logs to service_role;
alter table public.platform_audit_logs enable row level security;

-- Exact declarative seed set. Reconciliation is limited to these three system roles;
-- unrelated custom roles and permissions are not deleted.
with seeded_permissions(key, description) as (
  values
    ('platform.access', 'Enter the platform administration scope.'),
    ('platform.organisations.read', 'Read organisations across tenant boundaries.'),
    ('platform.memberships.read', 'Read platform memberships and member identities.'),
    ('platform.memberships.manage', 'Invite, activate, suspend and revoke platform memberships.'),
    ('platform.audit.read', 'Read the platform append-only audit trail.')
)
insert into public.platform_permissions(key, description)
select key, description from seeded_permissions
on conflict (key) do update set description = excluded.description;

insert into public.platform_roles(id, key, name, description, is_system_role)
values
  ('00000000-0000-4000-8000-000000000201', 'super_admin', 'Platform super administrator', 'Full platform access. The final active membership is lockout-protected.', true),
  ('00000000-0000-4000-8000-000000000202', 'platform_support', 'Platform support', 'Cross-tenant read access and platform membership operations, without audit access.', true),
  ('00000000-0000-4000-8000-000000000203', 'platform_auditor', 'Platform auditor', 'Read-only platform and audit access, without membership operations.', true)
on conflict (key) do update set
  name = excluded.name,
  description = excluded.description,
  is_system_role = true;

with expected(platform_role_key, platform_permission_key) as (
  values
    ('super_admin', 'platform.access'),
    ('super_admin', 'platform.organisations.read'),
    ('super_admin', 'platform.memberships.read'),
    ('super_admin', 'platform.memberships.manage'),
    ('super_admin', 'platform.audit.read'),
    ('platform_support', 'platform.access'),
    ('platform_support', 'platform.organisations.read'),
    ('platform_support', 'platform.memberships.read'),
    ('platform_support', 'platform.memberships.manage'),
    ('platform_auditor', 'platform.access'),
    ('platform_auditor', 'platform.organisations.read'),
    ('platform_auditor', 'platform.memberships.read'),
    ('platform_auditor', 'platform.audit.read')
), expected_ids as (
  select r.id as role_id, p.id as permission_id
  from expected e
  join public.platform_roles r on r.key = e.platform_role_key
  join public.platform_permissions p on p.key = e.platform_permission_key
), deleted as (
  delete from public.platform_role_permissions rp
  using public.platform_roles r
  where r.id = rp.platform_role_id
    and r.key in ('super_admin', 'platform_support', 'platform_auditor')
    and not exists (
      select 1 from expected_ids x
      where x.role_id = rp.platform_role_id
        and x.permission_id = rp.platform_permission_id
    )
  returning rp.*
)
insert into public.platform_role_permissions(platform_role_id, platform_permission_id)
select role_id, permission_id from expected_ids
on conflict do nothing;

-- The request identity, not the SECURITY DEFINER owner, determines operator status.
create or replace function public.is_platform_service_operator()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(auth.role() = 'service_role', false)
    or (session_user in ('postgres', 'supabase_admin') and auth.role() is null);
$$;

-- Platform permission resolution never reads users.is_platform_admin and never
-- substitutes an organisation or branch role for a platform role.
create or replace function public.has_platform_permission(_user_id uuid, _permission_key text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select _user_id is not null and exists (
    select 1
    from public.platform_memberships m
    join public.platform_role_permissions rp on rp.platform_role_id = m.platform_role_id
    join public.platform_permissions p on p.id = rp.platform_permission_id
    where m.user_id = _user_id
      and m.status = 'active'
      and p.key = _permission_key
  );
$$;

create or replace function public.can_operate_platform_memberships()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.is_platform_service_operator()
    or public.has_platform_permission(auth.uid(), 'platform.memberships.manage');
$$;

-- Tenant helpers are independent from the platform helpers above.
create or replace function public.is_active_organisation_member(_user_id uuid, _organisation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.organisation_memberships m
    join public.organisations o on o.id = m.organisation_id
    where m.user_id = _user_id
      and m.organisation_id = _organisation_id
      and m.status = 'active'
      and o.status = 'active'
  );
$$;

create or replace function public.is_active_branch_member(_user_id uuid, _branch_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.branch_memberships bm
    join public.organisation_memberships om
      on om.id = bm.organisation_membership_id
     and om.organisation_id = bm.organisation_id
    join public.organisations o on o.id = bm.organisation_id
    join public.branches b on b.id = bm.branch_id and b.organisation_id = bm.organisation_id
    where om.user_id = _user_id
      and bm.branch_id = _branch_id
      and bm.status = 'active'
      and om.status = 'active'
      and o.status = 'active'
      and b.status = 'active'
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
  select exists (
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
  select exists (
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

create or replace function public.can_read_tenant_role(_role_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.roles r
    where r.id = _role_id
      and (
        public.is_active_organisation_member(auth.uid(), r.organisation_id)
        or public.has_platform_permission(auth.uid(), 'platform.organisations.read')
      )
  );
$$;

create or replace function public.is_branch_membership_owner(_membership_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.branch_memberships bm
    join public.organisation_memberships om on om.id = bm.organisation_membership_id
    where bm.id = _membership_id
      and om.user_id = auth.uid()
  );
$$;

create or replace function public.can_read_branch_membership(_membership_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.is_branch_membership_owner(_membership_id)
    or public.has_platform_permission(auth.uid(), 'platform.memberships.read')
    or exists (
      select 1 from public.branch_memberships bm
      where bm.id = _membership_id
        and public.has_organisation_permission(
          auth.uid(), bm.organisation_id, 'organisation_memberships.read'
        )
    );
$$;

-- Compatibility projection only. No policy or authorization function reads the flag.
create or replace function public.sync_platform_admin_flag(_user_id uuid)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.users u
  set is_platform_admin = exists (
    select 1 from public.platform_memberships m
    where m.user_id = _user_id and m.status = 'active'
  )
  where u.id = _user_id;
$$;

create or replace function public.sync_platform_membership_user_flag()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform public.sync_platform_admin_flag(old.user_id);
  end if;
  if tg_op in ('INSERT', 'UPDATE') and (tg_op = 'INSERT' or new.user_id <> old.user_id) then
    perform public.sync_platform_admin_flag(new.user_id);
  end if;
  return coalesce(new, old);
end;
$$;

create or replace function public.enforce_platform_admin_flag_projection()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  new.is_platform_admin = exists (
    select 1 from public.platform_memberships m
    where m.user_id = new.id and m.status = 'active'
  );
  return new;
end;
$$;

create trigger users_platform_admin_projection
before insert or update on public.users
for each row execute function public.enforce_platform_admin_flag_projection();

create trigger platform_memberships_sync_user_flag
after insert or update or delete on public.platform_memberships
for each row execute function public.sync_platform_membership_user_flag();

-- Every seeded system role and its exact permission mapping is immutable.
create or replace function public.protect_system_platform_role()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if old.is_system_role then
    raise exception 'Seeded system platform role % is immutable', old.key;
  end if;
  return coalesce(new, old);
end;
$$;

create trigger platform_roles_protect_system
before update or delete on public.platform_roles
for each row execute function public.protect_system_platform_role();

create trigger platform_roles_set_updated_at
before update on public.platform_roles
for each row execute function public.set_updated_at();

create or replace function public.protect_system_platform_role_permissions()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  protected_role_id uuid;
begin
  protected_role_id = case when tg_op = 'DELETE' then old.platform_role_id else new.platform_role_id end;
  if exists (select 1 from public.platform_roles r where r.id = protected_role_id and r.is_system_role) then
    raise exception 'Permissions for seeded system platform roles are immutable';
  end if;
  if tg_op = 'UPDATE' and old.platform_role_id <> new.platform_role_id
    and exists (select 1 from public.platform_roles r where r.id = old.platform_role_id and r.is_system_role) then
    raise exception 'Permissions for seeded system platform roles are immutable';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger platform_role_permissions_protect_system
before insert or update or delete on public.platform_role_permissions
for each row execute function public.protect_system_platform_role_permissions();

-- Membership mutations serialize on the super_admin role row. The lock is held to
-- commit, so two concurrent transactions cannot each remove the other's final backup.
create or replace function public.lock_super_admin_role()
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  select id from public.platform_roles where key = 'super_admin' for update;
$$;

create or replace function public.assert_super_admin_remains(_excluding_membership_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.lock_super_admin_role();
  if not exists (
    select 1
    from public.platform_memberships m
    join public.platform_roles r on r.id = m.platform_role_id
    where r.key = 'super_admin'
      and m.status = 'active'
      and m.id <> _excluding_membership_id
  ) then
    raise exception 'Operation would leave Rybel Origin without an active platform super administrator';
  end if;
end;
$$;

create or replace function public.guard_platform_membership()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  old_is_active_super boolean := false;
  new_is_active_super boolean := false;
  procedure_call boolean := coalesce(current_setting('rybel.platform_membership_procedure', true), 'off') = 'on';
begin
  if tg_op = 'INSERT' then
    new_is_active_super = new.status = 'active' and exists (
      select 1 from public.platform_roles r where r.id = new.platform_role_id and r.key = 'super_admin'
    );
    if new_is_active_super then
      perform public.lock_super_admin_role();
    end if;
    if new.status <> 'invited' and not (public.can_operate_platform_memberships() and procedure_call) then
      raise exception 'Direct creation of non-invited platform memberships is restricted to operator procedures';
    end if;
    if not public.can_operate_platform_memberships()
      and (auth.uid() is null or new.user_id <> auth.uid() or new.status <> 'invited') then
      raise exception 'Authenticated users may only create their own invited platform membership';
    end if;
    if new.status = 'invited' and (
      new.joined_at is not null or new.last_activated_at is not null
      or new.revoked_at is not null or new.revoked_by is not null
    ) then
      raise exception 'Invited memberships cannot contain activation or revocation timestamps';
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if not public.is_platform_service_operator() then
      raise exception 'Physical deletion of platform memberships is prohibited';
    end if;
    old_is_active_super = old.status = 'active' and exists (
      select 1 from public.platform_roles r where r.id = old.platform_role_id and r.key = 'super_admin'
    );
    if old_is_active_super then
      perform public.assert_super_admin_remains(old.id);
    end if;
    return old;
  end if;

  if not (public.can_operate_platform_memberships() and procedure_call) then
    raise exception 'Platform membership changes are restricted to operator procedures';
  end if;
  if old.status = 'revoked' then
    raise exception 'A revoked platform membership is terminal and cannot be changed';
  end if;

  old_is_active_super = old.status = 'active' and exists (
    select 1 from public.platform_roles r where r.id = old.platform_role_id and r.key = 'super_admin'
  );
  new_is_active_super = new.status = 'active' and exists (
    select 1 from public.platform_roles r where r.id = new.platform_role_id and r.key = 'super_admin'
  );
  if new_is_active_super then
    perform public.lock_super_admin_role();
  end if;
  if old_is_active_super and not (
    new_is_active_super and new.platform_role_id = old.platform_role_id and new.user_id = old.user_id
  ) then
    perform public.assert_super_admin_remains(old.id);
  end if;

  if new.status = 'revoked' and (new.revoked_at is null or new.revoked_by is null) then
    raise exception 'Revocation requires revoked_at and revoked_by';
  end if;
  if new.status in ('active', 'suspended')
    and (new.joined_at is null or new.last_activated_at is null) then
    raise exception 'Active or suspended memberships require joined_at and last_activated_at';
  end if;
  return new;
end;
$$;

create trigger platform_memberships_guard
before insert or update or delete on public.platform_memberships
for each row execute function public.guard_platform_membership();

create trigger platform_memberships_set_updated_at
before update on public.platform_memberships
for each row execute function public.set_updated_at();

create or replace function public.prevent_platform_audit_mutation()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  raise exception 'Platform audit logs are append-only';
end;
$$;

create trigger platform_audit_logs_append_only
before update or delete on public.platform_audit_logs
for each row execute function public.prevent_platform_audit_mutation();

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
begin
  insert into public.platform_audit_logs(actor_id, action, subject_type, subject_id, target_user_id, metadata)
  values (coalesce(auth.uid(), _actor_id), _action, 'platform_membership', _subject_id, _target_user_id, coalesce(_metadata, '{}'::jsonb));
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
  insert into public.platform_memberships(user_id, platform_role_id, status)
  values (_user_id, role_id, 'invited')
  returning id into membership_id;
  perform public.write_platform_audit('platform_membership.invited', membership_id, _user_id, jsonb_build_object('role', _role_key));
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
  set status = 'active', joined_at = coalesce(m.joined_at, now()), last_activated_at = now(),
      revoked_at = null, revoked_by = null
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

create or replace function public.revoke_platform_membership(_membership_id uuid, _actor_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target uuid;
  actor uuid := coalesce(auth.uid(), _actor_id);
begin
  if not public.can_operate_platform_memberships() then
    raise exception 'platform.memberships.manage is required';
  end if;
  if actor is null or not exists (select 1 from public.users u where u.id = actor) then
    raise exception 'A valid operator user id is required for revocation';
  end if;
  perform set_config('rybel.platform_membership_procedure', 'on', true);
  update public.platform_memberships m
  set status = 'revoked', revoked_at = now(), revoked_by = actor
  where m.id = _membership_id and m.status <> 'revoked'
  returning m.user_id into target;
  if target is null then
    raise exception 'Membership is absent or already terminally revoked';
  end if;
  perform public.write_platform_audit('platform_membership.revoked', _membership_id, target, '{}'::jsonb, actor);
  return _membership_id;
end;
$$;

-- First-super-admin bootstrap is service-only. It never accepts a role or status
-- from the caller, and uses the same guarded lifecycle as subsequent activations.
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
  where m.user_id = _user_id and m.platform_role_id = super_role_id and m.status <> 'revoked'
  limit 1;
  if membership_id is null then
    insert into public.platform_memberships(user_id, platform_role_id, status)
    values (_user_id, super_role_id, 'invited')
    returning id into membership_id;
    perform public.write_platform_audit('platform_membership.invited', membership_id, _user_id, jsonb_build_object('role', 'super_admin', 'source', 'bootstrap'));
  end if;
  perform set_config('rybel.platform_membership_procedure', 'on', true);
  update public.platform_memberships m
  set status = 'active', joined_at = coalesce(m.joined_at, now()), last_activated_at = now(),
      revoked_at = null, revoked_by = null
  where m.id = membership_id;
  perform public.write_platform_audit('platform_membership.activated', membership_id, _user_id, jsonb_build_object('source', 'bootstrap'));
  return membership_id;
end;
$$;

create or replace function public.decommission_platform_account(_user_id uuid, _actor_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor uuid := coalesce(auth.uid(), _actor_id);
  revoked_count integer := 0;
begin
  if not public.can_operate_platform_memberships() then
    raise exception 'platform.memberships.manage is required';
  end if;
  if actor is null or not exists (select 1 from public.users u where u.id = actor) then
    raise exception 'A valid operator user id is required for decommissioning';
  end if;
  perform set_config('rybel.platform_membership_procedure', 'on', true);
  update public.platform_memberships m
  set status = 'revoked', revoked_at = now(), revoked_by = actor
  where m.user_id = _user_id and m.status <> 'revoked';
  get diagnostics revoked_count = row_count;
  perform public.write_platform_audit(
    'platform_account.decommissioned', null, _user_id,
    jsonb_build_object('revoked_memberships', revoked_count), actor
  );
  return revoked_count;
end;
$$;

-- Restrictive platform policies. Definitions are readable; privileged rows and all
-- mutations require the independent platform permissions or trusted procedures.
create policy "Authenticated users read platform role definitions"
on public.platform_roles for select to authenticated using (true);
create policy "Authenticated users read platform permission definitions"
on public.platform_permissions for select to authenticated using (true);
create policy "Authenticated users read platform role permission definitions"
on public.platform_role_permissions for select to authenticated using (true);

create policy "Users read own or permitted platform memberships"
on public.platform_memberships for select to authenticated
using (user_id = auth.uid() or public.has_platform_permission(auth.uid(), 'platform.memberships.read'));
create policy "Users create only their own invited membership"
on public.platform_memberships for insert to authenticated
with check (
  user_id = auth.uid()
  and status = 'invited'
  and joined_at is null and last_activated_at is null
  and revoked_at is null and revoked_by is null
);

create policy "Platform auditors read append-only audit logs"
on public.platform_audit_logs for select to authenticated
using (public.has_platform_permission(auth.uid(), 'platform.audit.read'));

-- Migration 0001 grants were intentionally deferred. Stage 2 grants read-only Data
-- API access and adds no direct tenant write policies; trusted procedures own writes.
grant select on public.organisations to authenticated;
grant select on public.branches to authenticated;
grant select on public.users to authenticated;
grant select on public.roles to authenticated;
grant select on public.permissions to authenticated;
grant select on public.role_permissions to authenticated;
grant select on public.organisation_memberships to authenticated;
grant select on public.branch_memberships to authenticated;
grant all on public.organisations to service_role;
grant all on public.branches to service_role;
grant all on public.users to service_role;
grant all on public.roles to service_role;
grant all on public.permissions to service_role;
grant all on public.role_permissions to service_role;
grant all on public.organisation_memberships to service_role;
grant all on public.branch_memberships to service_role;

create policy "Members read their organisations or platform readers read across tenants"
on public.organisations for select to authenticated
using (
  public.is_active_organisation_member(auth.uid(), id)
  or public.has_platform_permission(auth.uid(), 'platform.organisations.read')
);

create policy "Members read branches in their organisations or platform readers read across tenants"
on public.branches for select to authenticated
using (
  public.is_active_organisation_member(auth.uid(), organisation_id)
  or public.has_platform_permission(auth.uid(), 'platform.organisations.read')
);

create policy "Users read own profile or platform membership readers read profiles"
on public.users for select to authenticated
using (id = auth.uid() or public.has_platform_permission(auth.uid(), 'platform.memberships.read'));

create policy "Tenant members read their role definitions or platform readers read across tenants"
on public.roles for select to authenticated
using (
  public.is_active_organisation_member(auth.uid(), organisation_id)
  or public.has_platform_permission(auth.uid(), 'platform.organisations.read')
);

create policy "Authenticated users read tenant permission definitions"
on public.permissions for select to authenticated using (true);

create policy "Tenant members read role mappings or platform readers read across tenants"
on public.role_permissions for select to authenticated
using (public.can_read_tenant_role(role_id));

create policy "Users read own organisation memberships or authorised readers read tenant rows"
on public.organisation_memberships for select to authenticated
using (
  user_id = auth.uid()
  or public.has_organisation_permission(auth.uid(), organisation_id, 'organisation_memberships.read')
  or public.has_platform_permission(auth.uid(), 'platform.memberships.read')
);

create policy "Users read own branch memberships or authorised readers read tenant rows"
on public.branch_memberships for select to authenticated
using (public.can_read_branch_membership(id));

-- Functions are not anonymously callable. Security-definer functions re-check the
-- caller on every invocation; table policies remain a second, independent boundary.
revoke all on function public.is_platform_service_operator() from public, anon;
revoke all on function public.has_platform_permission(uuid, text) from public, anon;
revoke all on function public.can_operate_platform_memberships() from public, anon;
revoke all on function public.is_active_organisation_member(uuid, uuid) from public, anon;
revoke all on function public.is_active_branch_member(uuid, uuid) from public, anon;
revoke all on function public.has_organisation_permission(uuid, uuid, text) from public, anon;
revoke all on function public.has_branch_permission(uuid, uuid, text) from public, anon;
revoke all on function public.can_read_tenant_role(uuid) from public, anon;
revoke all on function public.is_branch_membership_owner(uuid) from public, anon;
revoke all on function public.can_read_branch_membership(uuid) from public, anon;
revoke all on function public.sync_platform_admin_flag(uuid) from public, anon;
revoke all on function public.sync_platform_membership_user_flag() from public, anon;
revoke all on function public.enforce_platform_admin_flag_projection() from public, anon;
revoke all on function public.protect_system_platform_role() from public, anon;
revoke all on function public.protect_system_platform_role_permissions() from public, anon;
revoke all on function public.lock_super_admin_role() from public, anon;
revoke all on function public.assert_super_admin_remains(uuid) from public, anon;
revoke all on function public.guard_platform_membership() from public, anon;
revoke all on function public.prevent_platform_audit_mutation() from public, anon;
revoke all on function public.write_platform_audit(text, uuid, uuid, jsonb, uuid) from public, anon;
revoke all on function public.invite_platform_membership(uuid, text) from public, anon;
revoke all on function public.activate_platform_membership(uuid) from public, anon;
revoke all on function public.suspend_platform_membership(uuid) from public, anon;
revoke all on function public.revoke_platform_membership(uuid, uuid) from public, anon;
revoke all on function public.bootstrap_platform_super_admin(uuid) from public, anon;
revoke all on function public.decommission_platform_account(uuid, uuid) from public, anon;

grant execute on function public.has_platform_permission(uuid, text) to authenticated, service_role;
grant execute on function public.is_active_organisation_member(uuid, uuid) to authenticated, service_role;
grant execute on function public.has_organisation_permission(uuid, uuid, text) to authenticated, service_role;
grant execute on function public.can_read_tenant_role(uuid) to authenticated, service_role;
grant execute on function public.can_read_branch_membership(uuid) to authenticated, service_role;
grant execute on function public.invite_platform_membership(uuid, text) to authenticated, service_role;
grant execute on function public.activate_platform_membership(uuid) to authenticated, service_role;
grant execute on function public.suspend_platform_membership(uuid) to authenticated, service_role;
grant execute on function public.revoke_platform_membership(uuid, uuid) to authenticated, service_role;
grant execute on function public.decommission_platform_account(uuid, uuid) to authenticated, service_role;
grant execute on function public.bootstrap_platform_super_admin(uuid) to service_role;

commit;
