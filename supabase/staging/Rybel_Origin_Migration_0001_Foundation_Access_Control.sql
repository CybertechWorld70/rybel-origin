-- Rybel Origin: foundational multi-tenant access model
-- Migration: 0001_foundation_access_control.sql
-- Status: development baseline; review and test before production.
-- Assumption: Supabase Auth is used, so public.users.id references auth.users(id).

begin;

create extension if not exists pgcrypto;

create type public.organisation_status as enum ('active', 'suspended', 'archived');
create type public.branch_status as enum ('active', 'inactive', 'archived');
create type public.membership_status as enum ('invited', 'active', 'suspended', 'removed');

create table public.organisations (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    slug text not null unique,
    status public.organisation_status not null default 'active',
    default_currency char(3) not null default 'NGN',
    timezone text not null default 'Africa/Lagos',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint organisations_name_not_blank check (length(trim(name)) > 0),
    constraint organisations_currency_format check (default_currency ~ '^[A-Z]{3}$')
);

create table public.branches (
    id uuid primary key default gen_random_uuid(),
    organisation_id uuid not null references public.organisations(id) on delete restrict,
    name text not null,
    code text not null,
    status public.branch_status not null default 'active',
    address jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint branches_name_not_blank check (length(trim(name)) > 0),
    constraint branches_code_not_blank check (length(trim(code)) > 0),
    constraint branches_org_code_unique unique (organisation_id, code),
    constraint branches_id_org_unique unique (id, organisation_id)
);

-- Application profile for a Supabase Auth identity. Authentication credentials
-- remain in auth.users; this table stores product-facing profile information.
create table public.users (
    id uuid primary key references auth.users(id) on delete cascade,
    full_name text,
    phone text,
    email_display text,
    avatar_url text,
    is_platform_admin boolean not null default false,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table public.roles (
    id uuid primary key default gen_random_uuid(),
    organisation_id uuid references public.organisations(id) on delete cascade,
    key text not null,
    name text not null,
    description text,
    is_system_role boolean not null default false,
    created_at timestamptz not null default now(),
    constraint roles_key_not_blank check (length(trim(key)) > 0),
    constraint roles_name_not_blank check (length(trim(name)) > 0),
    constraint roles_org_key_unique unique (organisation_id, key),
    constraint roles_id_org_unique unique (id, organisation_id)
);

-- A role with organisation_id NULL is a platform-level role definition.
-- Organisation-specific roles are scoped to one organisation.
create table public.permissions (
    id uuid primary key default gen_random_uuid(),
    key text not null unique,
    description text,
    created_at timestamptz not null default now(),
    constraint permissions_key_not_blank check (length(trim(key)) > 0)
);

create table public.role_permissions (
    role_id uuid not null references public.roles(id) on delete cascade,
    permission_id uuid not null references public.permissions(id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (role_id, permission_id)
);

-- One user may have memberships in many organisations. A role is assigned
-- at organisation level; branch-level assignments are handled separately.
create table public.organisation_memberships (
    id uuid primary key default gen_random_uuid(),
    organisation_id uuid not null references public.organisations(id) on delete restrict,
    user_id uuid not null references public.users(id) on delete cascade,
    role_id uuid not null references public.roles(id) on delete restrict,
    status public.membership_status not null default 'invited',
    invited_at timestamptz,
    joined_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint organisation_membership_user_unique unique (organisation_id, user_id),
    constraint organisation_membership_id_org_unique unique (id, organisation_id),
    constraint organisation_membership_role_scope_fk
      foreign key (role_id, organisation_id)
      references public.roles(id, organisation_id)
      deferrable initially immediate
);

-- A member can be assigned to multiple branches. Each assignment can carry
-- a branch-specific role, allowing a different role in different branches.
create table public.branch_memberships (
    id uuid primary key default gen_random_uuid(),
    organisation_id uuid not null,
    organisation_membership_id uuid not null,
    branch_id uuid not null,
    role_id uuid not null,
    status public.membership_status not null default 'active',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint branch_membership_unique
      unique (organisation_membership_id, branch_id),
    constraint branch_membership_org_membership_fk
      foreign key (organisation_membership_id, organisation_id)
      references public.organisation_memberships(id, organisation_id)
      on delete cascade,
    constraint branch_membership_branch_fk
      foreign key (branch_id, organisation_id)
      references public.branches(id, organisation_id)
      on delete restrict,
    constraint branch_membership_role_fk
      foreign key (role_id, organisation_id)
      references public.roles(id, organisation_id)
      on delete restrict
);

create index branches_organisation_idx on public.branches(organisation_id);
create index roles_organisation_idx on public.roles(organisation_id);
create index organisation_memberships_user_idx on public.organisation_memberships(user_id);
create index organisation_memberships_status_idx on public.organisation_memberships(organisation_id, status);
create index branch_memberships_branch_idx on public.branch_memberships(branch_id);
create index branch_memberships_org_idx on public.branch_memberships(organisation_id);

-- Keep updated_at consistent on mutable records.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger organisations_set_updated_at
before update on public.organisations
for each row execute function public.set_updated_at();

create trigger branches_set_updated_at
before update on public.branches
for each row execute function public.set_updated_at();

create trigger users_set_updated_at
before update on public.users
for each row execute function public.set_updated_at();

create trigger organisation_memberships_set_updated_at
before update on public.organisation_memberships
for each row execute function public.set_updated_at();

create trigger branch_memberships_set_updated_at
before update on public.branch_memberships
for each row execute function public.set_updated_at();

-- RLS is enabled now. Policies are intentionally added in a subsequent
-- security migration after the permission-resolution functions are reviewed.
alter table public.organisations enable row level security;
alter table public.branches enable row level security;
alter table public.users enable row level security;
alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;
alter table public.organisation_memberships enable row level security;
alter table public.branch_memberships enable row level security;

commit;
