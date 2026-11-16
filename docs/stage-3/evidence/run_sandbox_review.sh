#!/usr/bin/env bash
# Stage 3 review harness. Throwaway local PostgreSQL in /tmp only — never a live project.
# Usage: bash docs/stage-3/evidence/run_sandbox_review.sh [with-0003]
set -u
ROOT=$(cd "$(dirname "$0")/../../.." && pwd); ST="$ROOT/supabase/staging"; W=/tmp/s3; PORT=55432
mkdir -p $W/pg; grep -q '^pgtest:' /etc/passwd || echo 'pgtest:x:65534:65534::/tmp/s3:/bin/sh' >> /etc/passwd
chown -R 65534:65534 $W; R="setpriv --reuid=65534 --regid=65534 --clear-groups"
if ! psql -h $W -p $PORT -U postgres -tAc 'select 1' >/dev/null 2>&1; then
  rm -rf $W/pg; mkdir $W/pg; chown 65534:65534 $W/pg
  $R initdb -D $W/pg -U postgres >/dev/null; $R pg_ctl -D $W/pg -o "-k $W -p $PORT -c listen_addresses=''" -l $W/pg.log start >/dev/null; sleep 2
  psql -h $W -p $PORT -U postgres -qc "create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;"
fi
P="psql -h $W -p $PORT -U postgres -q -tA"; $P -c "drop database if exists rv" -c "create database rv"; Q="$P -d rv -v ON_ERROR_STOP=1"
$Q <<'SQL'
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
create schema auth; grant usage on schema auth to anon, authenticated, service_role;
create table auth.users(id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.role() returns text language sql stable as $$ select nullif(current_setting('request.jwt.claim.role', true), '') $$;
SQL
$Q -f "$ST/Rybel_Origin_Migration_0001_Foundation_Access_Control.sql" && echo "0001 applied"
$Q -f "$ST/Rybel_Origin_Migration_0002_Platform_Access_Control.sql" 2>/dev/null && echo "0002 applied"
[ "${1:-}" = with-0003 ] && $Q -f "$ST/proposed/PROPOSED_Rybel_Origin_Migration_0003_Stage3_Hardening.sql" && echo "PROPOSED 0003 applied"
A=10000000-0000-4000-8000-00000000000a; B=10000000-0000-4000-8000-00000000000b; S=10000000-0000-4000-8000-00000000000c; X=10000000-0000-4000-8000-00000000000d
$Q -c "insert into auth.users values ('$A','a'),('$B','b'),('$S','s'),('$X','x'); insert into public.users(id) values ('$A'),('$B'),('$S'),('$X');"
$Q -c "select public.bootstrap_platform_super_admin('$A')" >/dev/null
$Q -c "select public.activate_platform_membership(public.invite_platform_membership('$S','platform_support'))" >/dev/null
as(){ u=$1; shift; $P -d rv -c "select set_config('request.jwt.claim.sub','$u',false), set_config('request.jwt.claim.role','authenticated',false); set role authenticated;" -c "$*" 2>&1 | grep -E 'ERROR|^[0-9a-f-]{36}$|^[tf]$' | head -1; }
role_of(){ $Q -c "select string_agg(r.key||':'||m.status, ',' order by r.key) from platform_memberships m join platform_roles r on r.id=m.platform_role_id where user_id='$1'"; }
echo "P1 plain user forges audit row:      $(as $X "select public.write_platform_audit('x','$A','$A','{\"forged\":true}')" ) rows=$($Q -c "select count(*) from platform_audit_logs where metadata ? 'forged'")"
echo "P2 support invites+activates self as super_admin: $(as $S "select public.activate_platform_membership(public.invite_platform_membership('$S','super_admin'))") -> $(role_of $S)"
echo "P3 support revokes super_admin A:     $(as $S "select public.revoke_platform_membership(m.id) from platform_memberships m join platform_roles r on r.id=m.platform_role_id where m.user_id='$A' and r.key='super_admin'") -> $(role_of $A)"
echo "P4 plain user probes other user perm: $(as $X "select public.has_platform_permission('$S','platform.memberships.manage')")"
echo "P5 plain user self-invites super_admin: $(as $X "insert into platform_memberships(user_id,platform_role_id) values ('$X','00000000-0000-4000-8000-000000000201') returning id") -> $(role_of $X)"
echo "P6 plain user TRUNCATE audit log:     $(as $X "truncate public.platform_audit_logs") rows_left=$($Q -c "select count(*) from platform_audit_logs")"
echo "P7 anon reads memberships:            $($P -d rv -c "set role anon; select count(*) from platform_memberships" 2>&1 | tail -1)"
# Concurrency: fresh database state with two active supers
$Q -c "set session_replication_role=replica; delete from platform_memberships; set session_replication_role=origin;" 2>/dev/null
$Q -c "update users set is_platform_admin=false" >/dev/null
boot2(){ $Q -c "set session_replication_role=replica; delete from platform_memberships; set session_replication_role=origin;"
  for u in $A $B; do $Q -c "insert into platform_memberships(user_id,platform_role_id) values ('$u','00000000-0000-4000-8000-000000000201')" >/dev/null; done
  $Q -c "select public.activate_platform_membership(id) from platform_memberships" >/dev/null; }
race(){ iso=$1; boot2
  ( $P -d rv -c "begin isolation level $iso; select count(*) from platform_memberships; select pg_sleep(1); select public.decommission_platform_account('$A','$B'); commit;" >$W/t1 2>&1 ) &
  ( $P -d rv -c "begin isolation level $iso; select count(*) from platform_memberships; select pg_sleep(1); select public.decommission_platform_account('$B','$A'); commit;" >$W/t2 2>&1 ) &
  wait; echo "P8 concurrent mutual decommission [$iso]: t1=$(grep -o 'ERROR.*' $W/t1|head -1|cut -c1-80) t2=$(grep -o 'ERROR.*' $W/t2|head -1|cut -c1-80) active_supers=$($Q -c "select count(*) from platform_memberships where status='active'")"; }
race "read committed"; race "repeatable read"
C=10000000-0000-4000-8000-0000000000ee; $Q -c "insert into auth.users values ('$C','c'); insert into public.users(id) values ('$C')"
echo "P9 bootstrap second user while a super exists: $($P -d rv -c "select public.bootstrap_platform_super_admin('$C')" 2>&1 | head -1 | cut -c1-90)"
n0=$($Q -c "select count(*) from platform_audit_logs"); $P -d rv -c "select public.bootstrap_platform_super_admin('$A')" >/dev/null 2>&1; n1=$($Q -c "select count(*) from platform_audit_logs")
echo "P10 bootstrap replay on active super adds audit rows: $((n1-n0))"
echo "P11 tenant admin (org role) gets platform access: $($Q -c "select public.has_platform_permission('$X','platform.access')")"
