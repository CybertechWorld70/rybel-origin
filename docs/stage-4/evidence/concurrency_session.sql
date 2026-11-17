-- One genuine psql session for the Stage 4 two-session lifecycle race harness.
-- Required variables: isolation_sql, operation, target_user, action_sql, initial_snapshot_sql.
-- ON_ERROR_STOP is intentionally off so the failed transaction and rollback are captured.
\set ON_ERROR_STOP off
\set VERBOSITY verbose
\echo 'SESSION operation=' :operation 'target=' :target_user 'isolation=' :isolation_sql
begin isolation level :isolation_sql;
select pg_backend_pid() as backend_pid;
:initial_snapshot_sql
select pg_sleep(0.75);
:action_sql;
commit;
