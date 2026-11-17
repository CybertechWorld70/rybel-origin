#!/usr/bin/env bash
# Rybel Origin Stage 4: disposable PostgreSQL 17 validation only.
# Never targets a live project and never executes either operator script file.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../../.." && pwd)
ST="$ROOT/supabase/staging"
EVIDENCE="$ROOT/docs/stage-4/evidence"
SESSIONS="$EVIDENCE/sessions"
W=/tmp/rybel-origin-stage-4
PORT=55434
mkdir -p "$SESSIONS" "$W"
: >"$EVIDENCE/sandbox_results.txt"
: >"$EVIDENCE/concurrency_results.txt"
exec > >(tee "$EVIDENCE/sandbox_results.txt") 2>&1

echo "Rybel Origin Stage 4 disposable PostgreSQL review"
echo "UTC start: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
echo "No live database is used; operator script files are not executed."

if ! grep -q '^pgtest:' /etc/passwd; then
  echo 'pgtest:x:65534:65534::/tmp:/bin/sh' >> /etc/passwd
fi
chown -R 65534:65534 "$W"
R="setpriv --reuid=65534 --regid=65534 --clear-groups"
cleanup() {
  $R pg_ctl -D "$W/pg" -m immediate stop >/dev/null 2>&1 || true
}
trap cleanup EXIT

if ! psql -h "$W" -p "$PORT" -U postgres -tAc 'select 1' >/dev/null 2>&1; then
  rm -rf "$W/pg"
  mkdir -p "$W/pg"
  chown 65534:65534 "$W/pg"
  $R initdb -D "$W/pg" -U postgres >/dev/null
  $R pg_ctl -D "$W/pg" -o "-k $W -p $PORT -c listen_addresses=''" -l "$W/postgres.log" start >/dev/null
  psql -h "$W" -p "$PORT" -U postgres -q -c 'create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;'
fi

P="psql -h $W -p $PORT -U postgres -q -tA"
$P -c 'drop database if exists rybel_s4' -c 'create database rybel_s4'
Q="$P -d rybel_s4 -v ON_ERROR_STOP=1"
$Q <<'SQL'
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
create table auth.users(
  id uuid primary key,
  email text,
  phone text,
  raw_user_meta_data jsonb default '{}'::jsonb
);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create function auth.role() returns text language sql stable as $$
  select nullif(current_setting('request.jwt.claim.role', true), '')
$$;
SQL

$Q -f "$ST/Rybel_Origin_Migration_0001_Foundation_Access_Control.sql" >/dev/null
$Q -f "$ST/Rybel_Origin_Migration_0002_Platform_Access_Control.sql" >/dev/null
$Q -f "$ST/Rybel_Origin_Migration_0003_Security_Hardening.sql" >/dev/null
echo "PASS | 0001, unchanged 0002, and staged 0003 applied in order to disposable PostgreSQL $(${P} -d rybel_s4 -c 'show server_version')"

A=10000000-0000-4000-8000-00000000000a
B=10000000-0000-4000-8000-00000000000b
S=10000000-0000-4000-8000-00000000000c
X=10000000-0000-4000-8000-00000000000d
ORG=20000000-0000-4000-8000-000000000001
TENANT_ROLE=30000000-0000-4000-8000-000000000001
SUPER_ROLE=00000000-0000-4000-8000-000000000201
SUPPORT_ROLE=00000000-0000-4000-8000-000000000202
AUDITOR_ROLE=00000000-0000-4000-8000-000000000203

$Q -c "insert into auth.users(id,email) values ('$A','a@example.test'),('$B','b@example.test'),('$S','support@example.test'),('$X','plain@example.test')"
$Q -c "select public.bootstrap_platform_super_admin('$A')" >/dev/null
$Q -c "select public.activate_platform_membership(public.invite_platform_membership('$S','platform_support'))" >/dev/null
$Q -c "insert into public.organisations(id,name,slug) values ('$ORG','Synthetic lender','synthetic'); insert into public.roles(id,organisation_id,key,name) values ('$TENANT_ROLE','$ORG','tenant_admin','Tenant administrator'); insert into public.organisation_memberships(organisation_id,user_id,role_id,status) values ('$ORG','$B','$TENANT_ROLE','active')"

as_user() {
  local user=$1
  local sql=$2
  $P -d rybel_s4 \
    -c "select set_config('request.jwt.claim.sub','$user',false), set_config('request.jwt.claim.role','authenticated',false); set role authenticated;" \
    -c "$sql" 2>&1
}

expect_auth_error() {
  local label=$1 user=$2 sql=$3 pattern=$4 output
  output=$(as_user "$user" "$sql" || true)
  if grep -Eq "$pattern" <<<"$output"; then
    echo "PASS | $label | $(grep -E 'ERROR:' <<<"$output" | head -1)"
  else
    echo "FAIL | $label | $output"
    exit 1
  fi
}

expect_operator_error() {
  local label=$1 sql=$2 pattern=$3 output
  output=$($P -d rybel_s4 -c "$sql" 2>&1 || true)
  if grep -Eq "$pattern" <<<"$output"; then
    echo "PASS | $label | $(grep -E 'ERROR:' <<<"$output" | head -1)"
  else
    echo "FAIL | $label | $output"
    exit 1
  fi
}

expect_value() {
  local label=$1 expected=$2 sql=$3 actual
  actual=$($Q -c "$sql")
  if [[ "$actual" == "$expected" ]]; then
    echo "PASS | $label | $actual"
  else
    echo "FAIL | $label | expected=$expected actual=$actual"
    exit 1
  fi
}

expect_auth_error "forged audit function write denied" "$X" "select public.write_platform_audit('forged',null,'$X','{}'::jsonb)" 'permission denied'
expect_auth_error "direct audit insert denied" "$X" "insert into public.platform_audit_logs(action,subject_type) values ('forged','platform_membership')" 'permission denied'
expect_auth_error "audit update denied" "$X" "update public.platform_audit_logs set action='rewritten'" 'permission denied|append-only'
expect_auth_error "audit single delete denied" "$X" "delete from public.platform_audit_logs where actor_id is null" 'permission denied|append-only'
expect_auth_error "audit bulk delete denied" "$X" "delete from public.platform_audit_logs" 'permission denied|append-only'
expect_auth_error "audit TRUNCATE denied" "$X" "truncate public.platform_audit_logs" 'permission denied|prohibited'
expect_operator_error "audit update remains append-only for table owner" "update public.platform_audit_logs set action='rewritten'" 'append-only'
expect_operator_error "audit bulk delete remains append-only for table owner" "delete from public.platform_audit_logs" 'append-only'
expect_operator_error "audit TRUNCATE blocked for table owner" "truncate public.platform_audit_logs" 'prohibited'
expect_value "all audit probes left rows intact" "4" "select count(*) from public.platform_audit_logs"

expect_auth_error "support cannot invite itself as super_admin" "$S" "select public.invite_platform_membership('$S','super_admin')" 'super administrator|service operator'
expect_auth_error "support cannot demote a super_admin" "$S" "select public.change_platform_membership_role(m.id,'platform_support') from public.platform_memberships m where m.user_id='$A'" 'super administrator|service operator'
expect_auth_error "support cannot suspend a super_admin" "$S" "select public.suspend_platform_membership(m.id) from public.platform_memberships m where m.user_id='$A'" 'super administrator|service operator'
expect_auth_error "support cannot revoke a super_admin" "$S" "select public.revoke_platform_membership(m.id) from public.platform_memberships m where m.user_id='$A'" 'super administrator|service operator'
expect_auth_error "support cannot delete a super_admin" "$S" "delete from public.platform_memberships where user_id='$A'" 'permission denied|prohibited|super administrator'
for role in "$SUPER_ROLE" "$SUPPORT_ROLE" "$AUDITOR_ROLE"; do
  expect_auth_error "pending self-assignment denied for role $role" "$X" "insert into public.platform_memberships(user_id,platform_role_id) values ('$X','$role')" 'permission denied|trusted procedures'
done
expect_auth_error "plain user cannot invite through a non-super RPC" "$X" "select public.invite_platform_membership('$X','platform_support')" 'platform.memberships.manage is required'
expect_value "no self-assigned membership was stored" "0" "select count(*) from public.platform_memberships where user_id='$X'"

output=$($P -d rybel_s4 -c "set role anon; select count(*) from public.platform_memberships" 2>&1 || true)
if grep -q 'permission denied' <<<"$output"; then echo "PASS | anonymous membership read has no table privilege"; else echo "FAIL | anonymous read: $output"; exit 1; fi
value=$(as_user "$X" "select public.has_platform_permission('$S','platform.memberships.manage')" | tail -1)
[[ "$value" == "f" ]] && echo "PASS | cross-user platform permission probe returns false" || { echo "FAIL | permission probe: $value"; exit 1; }
value=$(as_user "$X" "select public.is_active_organisation_member('$B','$ORG')" | tail -1)
[[ "$value" == "f" ]] && echo "PASS | cross-user tenant permission probe returns false" || { echo "FAIL | tenant probe: $value"; exit 1; }

$Q -c "set session_replication_role=replica; update public.users set is_platform_admin=true where id='$B'; set session_replication_role=origin"
expect_value "tenant admin and forged compatibility flag grant no platform access" "t|f|f|t" "select public.has_platform_permission('$A','platform.access'), public.has_platform_permission('$B','platform.access'), public.is_active_organisation_member('$A','$ORG'), public.is_active_organisation_member('$B','$ORG')"

before=$($Q -c "select count(*) from public.platform_audit_logs")
$Q -c "select public.bootstrap_platform_super_admin('$A')" >/dev/null
after=$($Q -c "select count(*) from public.platform_audit_logs")
[[ "$before" == "$after" ]] && echo "PASS | bootstrap replay adds zero audit rows" || { echo "FAIL | bootstrap replay: before=$before after=$after"; exit 1; }
expect_operator_error "second bootstrap is refused after first super exists" "select public.bootstrap_platform_super_admin('$B')" 'already bootstrapped'
for role in super_admin platform_support platform_auditor; do
  expect_operator_error "system role $role is immutable" "update public.platform_roles set name='Changed' where key='$role'" 'immutable'
done

$Q -c "select public.activate_platform_membership(public.invite_platform_membership('$X','platform_support'))" >/dev/null
$Q -c "select public.revoke_platform_membership((select id from public.platform_memberships where user_id='$X'),'$A')" >/dev/null
expect_value "operator revocation ignores spoofed UUID and records session identity" "|postgres" "select coalesce(revoked_by::text,''),revoked_by_operator from public.platform_memberships where user_id='$X'"
expect_value "operator audit actor is null with verified database_session source" "|database_session|postgres" "select coalesce(actor_id::text,''),metadata->>'actor_source',metadata->>'operator_identity' from public.platform_audit_logs where action='platform_membership.revoked' and target_user_id='$X'"
expect_operator_error "revoked membership cannot be reactivated" "select public.activate_platform_membership(id) from public.platform_memberships where user_id='$X'" 'terminally revoked'

PROFILE=10000000-0000-4000-8000-0000000000f1
$Q -c "insert into auth.users(id,email,phone,raw_user_meta_data) values ('$PROFILE','new@example.test','','{\"full_name\":\"  Synthetic User  \",\"phone\":\" 08000000000 \",\"is_platform_admin\":true,\"role\":\"super_admin\",\"organisation_id\":\"$ORG\"}'::jsonb)"
expect_value "signup creates sanitized profile with no default platform flag" "Synthetic User|08000000000|new@example.test|f" "select full_name,phone,email_display,is_platform_admin from public.users where id='$PROFILE'"
expect_value "signup creates no platform or tenant membership" "0|0" "select (select count(*) from public.platform_memberships where user_id='$PROFILE'),(select count(*) from public.organisation_memberships where user_id='$PROFILE')"
$Q -c "insert into auth.users(id,email,raw_user_meta_data) values ('$PROFILE','changed@example.test','{\"full_name\":\"Replacement\"}'::jsonb) on conflict(id) do update set email=excluded.email"
expect_value "repeated auth trigger remains duplicate-free and does not overwrite profile" "1|Synthetic User" "select count(*),max(full_name) from public.users where id='$PROFILE'"
MALFORMED=10000000-0000-4000-8000-0000000000f2
$Q -c "insert into auth.users(id,email,raw_user_meta_data) values ('$MALFORMED','malformed@example.test','[]'::jsonb)"
expect_value "non-object optional metadata is safe" "1" "select count(*) from public.users where id='$MALFORMED' and full_name is null"
FAILED=10000000-0000-4000-8000-0000000000f3
$Q -c "create function public.test_signup_failure() returns trigger language plpgsql as \$\$ begin raise exception 'synthetic signup failure'; end; \$\$; create trigger test_signup_failure after insert on auth.users for each row execute function public.test_signup_failure()"
expect_operator_error "synthetic signup trigger failure is surfaced" "insert into auth.users(id,email) values ('$FAILED','failure@example.test')" 'synthetic signup failure'
$Q -c "drop trigger test_signup_failure on auth.users; drop function public.test_signup_failure()"
expect_value "failed signup rolls back auth identity and profile" "0|0" "select (select count(*) from auth.users where id='$FAILED'),(select count(*) from public.users where id='$FAILED')"

reset_two_supers() {
  $Q -c "set session_replication_role=replica; delete from public.platform_audit_logs; delete from public.platform_memberships; set session_replication_role=origin; update public.users set is_platform_admin=false"
  $Q -c "select public.bootstrap_platform_super_admin('$A')" >/dev/null
  $Q -c "select public.activate_platform_membership(public.invite_platform_membership('$B','super_admin'))" >/dev/null
}

action_for() {
  local operation=$1 target=$2
  case "$operation" in
    demotion) echo "select public.change_platform_membership_role((select m.id from public.platform_memberships m join public.platform_roles r on r.id=m.platform_role_id where m.user_id='$target' and r.key='super_admin'),'platform_support')" ;;
    suspension) echo "select public.suspend_platform_membership((select m.id from public.platform_memberships m join public.platform_roles r on r.id=m.platform_role_id where m.user_id='$target' and r.key='super_admin'))" ;;
    revocation) echo "select public.revoke_platform_membership((select m.id from public.platform_memberships m join public.platform_roles r on r.id=m.platform_role_id where m.user_id='$target' and r.key='super_admin'))" ;;
    deletion) echo "delete from public.platform_memberships where user_id='$target'" ;;
    *) echo "Unknown operation $operation" >&2; exit 1 ;;
  esac
}

run_race() {
  local operation=$1 isolation_label=$2 isolation_sql=$3 slug summary_a summary_b active errors_a errors_b success_count
  slug=${isolation_label// /_}
  reset_two_supers
  local snapshot="select count(*) as active_supers_before from public.platform_memberships m join public.platform_roles r on r.id=m.platform_role_id where r.key='super_admin' and m.status='active';"
  local log_a="$SESSIONS/${operation}_${slug}_A.txt"
  local log_b="$SESSIONS/${operation}_${slug}_B.txt"
  $P -d rybel_s4 -v "isolation_sql=$isolation_sql" -v "operation=$operation" -v "target_user=$A" -v "initial_snapshot_sql=$snapshot" -v "action_sql=$(action_for "$operation" "$A")" -f "$EVIDENCE/concurrency_session.sql" >"$log_a" 2>&1 &
  local pid_a=$!
  $P -d rybel_s4 -v "isolation_sql=$isolation_sql" -v "operation=$operation" -v "target_user=$B" -v "initial_snapshot_sql=$snapshot" -v "action_sql=$(action_for "$operation" "$B")" -f "$EVIDENCE/concurrency_session.sql" >"$log_b" 2>&1 &
  local pid_b=$!
  wait "$pid_a"
  wait "$pid_b"
  active=$($Q -c "select count(*) from public.platform_memberships m join public.platform_roles r on r.id=m.platform_role_id where r.key='super_admin' and m.status='active'")
  errors_a=$(grep -c 'ERROR:' "$log_a" || true)
  errors_b=$(grep -c 'ERROR:' "$log_b" || true)
  summary_a=$(grep 'ERROR:' "$log_a" | head -1 || true)
  summary_b=$(grep 'ERROR:' "$log_b" | head -1 || true)
  if [[ "$isolation_label" == "read committed" ]]; then
    success_count=$((2-errors_a-errors_b))
    if [[ "$active" == "1" && "$success_count" == "1" ]] && { grep -q 'without an active platform super administrator' "$log_a" || grep -q 'without an active platform super administrator' "$log_b"; }; then
      echo "PASS | $operation | $isolation_label | exactly one success; one active super remains" | tee -a "$EVIDENCE/concurrency_results.txt"
    else
      echo "FAIL | $operation | $isolation_label | active=$active errors=$errors_a,$errors_b" | tee -a "$EVIDENCE/concurrency_results.txt"
      exit 1
    fi
  else
    if [[ "$active" == "2" && "$errors_a" == "1" && "$errors_b" == "1" ]] && grep -q 'require READ COMMITTED isolation' "$log_a" && grep -q 'require READ COMMITTED isolation' "$log_b"; then
      echo "PASS | $operation | $isolation_label | both rejected before mutation; two active supers remain" | tee -a "$EVIDENCE/concurrency_results.txt"
    else
      echo "FAIL | $operation | $isolation_label | active=$active errors=$errors_a,$errors_b" | tee -a "$EVIDENCE/concurrency_results.txt"
      exit 1
    fi
  fi
  {
    echo "  session A: ${summary_a:-committed without ERROR}"
    echo "  session B: ${summary_b:-committed without ERROR}"
  } >>"$EVIDENCE/concurrency_results.txt"
}

for operation in demotion suspension revocation deletion; do
  run_race "$operation" "read committed" "read committed"
  run_race "$operation" "repeatable read" "repeatable read"
  run_race "$operation" "serializable" "serializable"
done

echo "PASS | all security, profile, lifecycle, and genuine two-session checks passed"
echo "UTC finish: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
echo "Concurrency mechanism: super_admin role-row lock at READ COMMITTED; stricter isolation raises SQLSTATE 55000 before mutation and requires whole-transaction retry at READ COMMITTED."
