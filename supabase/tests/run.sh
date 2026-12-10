#!/usr/bin/env bash
# Checks the access rules and functions in a throwaway local PostgreSQL (16+), with the real SQL files:
#   bash supabase/tests/run.sh
# stub.sql stands in for Supabase's auth schema (auth.uid() reads request.jwt.claims). Run as a user
# that can start PostgreSQL (as root it switches to the postgres user). Nothing outside a temp folder is touched.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
sql="$(dirname "$here")"
bin="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
[ -x "$bin/initdb" ] || bin="$(dirname "$(command -v initdb)")"
run() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/bash -c "$*"; else bash -c "$*"; fi; }
dir="$(mktemp -d /tmp/pgtest-XXXXXX)"
chmod 777 "$dir"
cp "$sql"/academy.sql "$sql"/coach-requests.sql "$sql"/subscriptions.sql "$sql"/invites.sql "$sql"/family-matches.sql \
   "$sql"/staff-codes.sql "$sql"/social.sql "$sql"/social-2.sql "$here"/stub.sql "$here"/social-test.sql "$here"/del-test.sql \
   "$here"/social2-test.sql "$sql"/social-3.sql "$here"/social3-test.sql "$sql"/family.sql "$here"/family-test.sql "$sql"/coaching.sql "$here"/coaching-test.sql "$sql"/onboarding.sql "$here"/onboarding-test.sql \
   "$here"/storage-stub.sql "$sql"/test-results.sql "$here"/test-results-test.sql \
   "$sql"/family-2.sql "$here"/family2-test.sql "$sql"/coaching-2.sql "$here"/coaching2-test.sql "$dir"/
chmod 644 "$dir"/*.sql
port=5499
run "'$bin/initdb' -D '$dir/data' -A trust -U postgres >/dev/null"
run "'$bin/pg_ctl' -D '$dir/data' -o \"-p $port -k $dir -c listen_addresses=''\" -l '$dir/pg.log' -w start >/dev/null"
trap 'run "\"$bin/pg_ctl\" -D \"$dir/data\" -m fast -w stop >/dev/null" || true; rm -rf "$dir"' EXIT
psql() { run "'$bin/psql' -h '$dir' -p $port -U postgres -d postgres -v ON_ERROR_STOP=1 -q $*"; }
for f in stub academy coach-requests subscriptions invites family-matches staff-codes social; do psql "-f '$dir/$f.sql'" >/dev/null; done
psql "-f '$dir/social-test.sql'" >/dev/null
psql "-At -c \"select format('usernames and connections: %s of %s passed', count(*) filter (where ok), count(*)) from public.qa_results\""
psql "-At -c \"select '  FAILED: ' || label from public.qa_results where ok is not true order by n\""
f1=$(psql "-At -c \"select count(*) from public.qa_results where ok is not true\"")
psql "-f '$dir/del-test.sql'" >/dev/null
psql "-At -c \"select format('account deletion: %s of %s passed', count(*) filter (where ok), count(*)) from public.qa_results\""
psql "-At -c \"select '  FAILED: ' || label from public.qa_results where ok is not true order by n\""
f2=$(psql "-At -c \"select count(*) from public.qa_results where ok is not true\"")
# Upgrade path: social-2.sql on the database the checks above left behind.
psql "-f '$dir/social-2.sql'" >/dev/null
psql "-f '$dir/social2-test.sql'" >/dev/null
psql "-At -c \"select format('consents, privacy, approvals, moderation: %s of %s passed', count(*) filter (where ok), count(*)) from public.qa_results\""
psql "-At -c \"select '  FAILED: ' || label from public.qa_results where ok is not true order by n\""
f3=$(psql "-At -c \"select count(*) from public.qa_results where ok is not true\"")
# Upgrade path: social-3.sql (names instead of usernames, profiles), then once more to check it is safe to rerun.
psql "-f '$dir/social-3.sql'" >/dev/null
psql "-f '$dir/social3-test.sql'" >/dev/null
psql "-f '$dir/social-3.sql'" >/dev/null
psql "-q -c \"select public.qa('running social-3.sql again keeps a family''s choice not to be found', (select not discoverable from public.profiles where user_id = 'dddddddd-dddd-dddd-dddd-dddddddddddd'))\"" >/dev/null
psql "-At -c \"select format('names, three kinds of account, profiles: %s of %s passed', count(*) filter (where ok), count(*)) from public.qa_results\""
psql "-At -c \"select '  FAILED: ' || label from public.qa_results where ok is not true order by n\""
f4=$(psql "-At -c \"select count(*) from public.qa_results where ok is not true\"")
# Upgrade path: family.sql (several children and parents per family), run twice to check it is safe to rerun.
before=$(psql "-At -c \"select coalesce(max(n), 0) from public.qa_results\"")
psql "-f '$dir/family.sql'" >/dev/null
psql "-f '$dir/family.sql'" >/dev/null
psql "-f '$dir/family-test.sql'" >/dev/null
psql "-At -c \"select format('families: children, parents, invites, removal: %s of %s passed', count(*) filter (where ok), count(*)) from public.qa_results where n > $before\""
psql "-At -c \"select '  FAILED: ' || label from public.qa_results where ok is not true and n > $before order by n\""
f5=$(psql "-At -c \"select count(*) from public.qa_results where ok is not true and n > $before\"")
# Upgrade path: coaching.sql (requests with a session count, plans, invite links), run twice.
before=$(psql "-At -c \"select coalesce(max(n), 0) from public.qa_results\"")
psql "-f '$dir/coaching.sql'" >/dev/null
psql "-f '$dir/coaching.sql'" >/dev/null
psql "-f '$dir/coaching-test.sql'" >/dev/null
psql "-At -c \"select format('coaches: requests, plans, sessions, goals, invites: %s of %s passed', count(*) filter (where ok), count(*)) from public.qa_results where n > $before\""
psql "-At -c \"select '  FAILED: ' || label from public.qa_results where ok is not true and n > $before order by n\""
f6=$(psql "-At -c \"select count(*) from public.qa_results where ok is not true and n > $before\"")
# Upgrade path: onboarding.sql (the sign-up answers), run twice.
before=$(psql "-At -c \"select coalesce(max(n), 0) from public.qa_results\"")
psql "-f '$dir/onboarding.sql'" >/dev/null
psql "-f '$dir/onboarding.sql'" >/dev/null
psql "-f '$dir/onboarding-test.sql'" >/dev/null
psql "-At -c \"select format('sign-up answers: details, health consent, coach profile, family code: %s of %s passed', count(*) filter (where ok), count(*)) from public.qa_results where n > $before\""
psql "-At -c \"select '  FAILED: ' || label from public.qa_results where ok is not true and n > $before order by n\""
f7=$(psql "-At -c \"select count(*) from public.qa_results where ok is not true and n > $before\"")
# Test results in private storage (test-results.sql), run twice.
before=$(psql "-At -c \"select coalesce(max(n), 0) from public.qa_results\"")
psql "-f '$dir/storage-stub.sql'" >/dev/null
psql "-f '$dir/test-results.sql'" >/dev/null
psql "-f '$dir/test-results.sql'" >/dev/null
psql "-f '$dir/test-results-test.sql'" >/dev/null
psql "-At -c \"select format('test results: private storage: %s of %s passed', count(*) filter (where ok), count(*)) from public.qa_results where n > $before\""
psql "-At -c \"select '  FAILED: ' || label from public.qa_results where ok is not true and n > $before order by n\""
f8=$(psql "-At -c \"select count(*) from public.qa_results where ok is not true and n > $before\"")
# Families part 2 (family-2.sql): which children each parent follows, run twice.
before=$(psql "-At -c \"select coalesce(max(n), 0) from public.qa_results\"")
psql "-f '$dir/family-2.sql'" >/dev/null
psql "-f '$dir/family-2.sql'" >/dev/null
psql "-f '$dir/family2-test.sql'" >/dev/null
psql "-At -c \"select format('families: children each parent follows, profile: %s of %s passed', count(*) filter (where ok), count(*)) from public.qa_results where n > $before\""
psql "-At -c \"select '  FAILED: ' || label from public.qa_results where ok is not true and n > $before order by n\""
f9=$(psql "-At -c \"select count(*) from public.qa_results where ok is not true and n > $before\"")
# Coaches part 2 (coaching-2.sql): languages and whom a coach coaches on the card, run twice.
before=$(psql "-At -c \"select coalesce(max(n), 0) from public.qa_results\"")
psql "-f '$dir/coaching-2.sql'" >/dev/null
psql "-f '$dir/coaching-2.sql'" >/dev/null
psql "-f '$dir/coaching2-test.sql'" >/dev/null
psql "-At -c \"select format('coaches: languages and who they coach: %s of %s passed', count(*) filter (where ok), count(*)) from public.qa_results where n > $before\""
psql "-At -c \"select '  FAILED: ' || label from public.qa_results where ok is not true and n > $before order by n\""
f10=$(psql "-At -c \"select count(*) from public.qa_results where ok is not true and n > $before\"")
[ "$f10" = 0 ] && [ "$f9" = 0 ] && [ "$f8" = 0 ] && [ "$f1" = 0 ] && [ "$f2" = 0 ] && [ "$f3" = 0 ] && [ "$f4" = 0 ] && [ "$f5" = 0 ] && [ "$f6" = 0 ] && [ "$f7" = 0 ]
