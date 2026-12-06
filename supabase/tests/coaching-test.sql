\set QUIET on
\set VERBOSITY terse
-- Runs after family-test.sql, with supabase/coaching.sql applied on top (the upgrade path).
-- New accounts: coach Mert (1515…), family Aylin (1616…) with Deniz and Ela, adult player Can (1717…),
-- another coach (1818…) and another family (1919…).

insert into auth.users (id, email) values
 ('15151515-1515-1515-1515-151515151515', 'mert.coach@example.com'),
 ('16161616-1616-1616-1616-161616161616', 'aylin.kaya@example.com'),
 ('17171717-1717-1717-1717-171717171717', 'can.player@example.com'),
 ('18181818-1818-1818-1818-181818181818', 'other.coach@example.com'),
 ('19191919-1919-1919-1919-191919191919', 'stranger.family@example.com');

set role authenticated;
select set_config('request.jwt.claims', '{"sub":"15151515-1515-1515-1515-151515151515"}', false) \g /dev/null
select public.register_profile_v3('Mert', 'Aydın', 'coach', 'privacy-2026-11b') \g /dev/null
select public.update_my_profile_v2(null, null, '{"club":"Topspin Tennis Academy","city":"Ankara","certifications":"GPTCA, WTA","bio":"Juniors and competitive players."}'::jsonb, null, null) \g /dev/null
select set_config('request.jwt.claims', '{"sub":"18181818-1818-1818-1818-181818181818"}', false) \g /dev/null
select public.register_profile_v3('Merve', 'Yıldız', 'coach', 'privacy-2026-11b') \g /dev/null
select set_config('request.jwt.claims', '{"sub":"17171717-1717-1717-1717-171717171717"}', false) \g /dev/null
select public.register_profile_v3('Can', 'Demir', 'player', 'privacy-2026-11b') \g /dev/null
select set_config('request.jwt.claims', '{"sub":"19191919-1919-1919-1919-191919191919"}', false) \g /dev/null
select public.register_profile_v3('Ali', 'Yılmaz', 'family', 'privacy-2026-11b') \g /dev/null
select set_config('request.jwt.claims', '{"sub":"16161616-1616-1616-1616-161616161616"}', false) \g /dev/null
select public.register_profile_v3('Deniz', 'Kaya', 'family', 'privacy-2026-11b') \g /dev/null
select public.update_my_profile_v2(null, null, '{"parentName":"Aylin Kaya"}'::jsonb, null, null) \g /dev/null
select public.family_add_child('Ela', 'Kaya', 2015) \g /dev/null
create temporary table k as select
  '16161616-1616-1616-1616-161616161616'::text as deniz,
  (select c ->> 'id' from jsonb_array_elements(public.my_family() -> 'children') c where c ->> 'name' = 'Ela Kaya') as ela;
grant select on k to authenticated, anon;

-- ---------- finding a coach ----------
select public.qa('search: a family finds a coach by name, club or city',
  (select count(*) from public.coach_search('mert') where username is not null) = 1
  and (select count(*) from public.coach_search('topspin tennis')) = 1
  and (select count(*) from public.coach_search('ankara')) = 2
  and (select club from public.coach_search('mert')) = 'Topspin Tennis Academy');
select public.qa('search: one letter finds nothing', (select count(*) from public.coach_search('m')) = 0);
create temporary table mert as select username from public.coach_search('mert');
grant select on mert to authenticated, anon;
select public.qa('coach profile: about the coach, and each of my children with no request yet',
  (public.coach_profile((select username from mert)) ->> 'certifications') = 'GPTCA, WTA'
  and jsonb_array_length(public.coach_profile((select username from mert)) -> 'players') = 2
  and (public.coach_profile((select username from mert)) -> 'players' -> 0 ->> 'requestId') is null);

-- ---------- a request ----------
select public.qa('request: the number of sessions must be 1 to 50',
  (public.coaching_request((select username from mert), array[(select ela from k)], 0, 60, current_date + 7, null) ->> 'error') = 'bad_sessions');
select public.qa('request: a session is 60 or 90 minutes',
  (public.coaching_request((select username from mert), array[(select ela from k)], 10, 45, current_date + 7, null) ->> 'error') = 'bad_minutes');
select public.qa('request: only for my own children',
  (public.coaching_request((select username from mert), array['17171717-1717-1717-1717-171717171717'], 10, 60, null, null) ->> 'error') = 'not_family');
select public.qa('request: one request for each chosen child',
  jsonb_array_length(public.coaching_request((select username from mert), array[(select deniz from k), (select ela from k)], 10, 60, current_date + 7,
    'Hi Mert, Deniz trains 3 times a week.') -> 'ids') = 2);
select public.qa('request: no second open request to the same coach',
  (public.coaching_request((select username from mert), array[(select ela from k)], 4, 60, null, null) ->> 'error') = 'already_requested');
select public.qa('request: the coach profile shows it as open', (public.coach_profile((select username from mert)) -> 'players' -> 0 ->> 'requestId') is not null);

select set_config('request.jwt.claims', '{"sub":"15151515-1515-1515-1515-151515151515"}', false) \g /dev/null
select public.qa('coach: sees nothing of the child before agreeing', not public.can_see_player((select deniz from k)) and not public.can_see_player((select ela from k)));
select public.qa('coach: sees both requests, who sent them, the child''s name and the note',
  jsonb_array_length(public.coaching_overview() -> 'requests') = 2
  and (select bool_and(r ->> 'requestedByName' = 'Aylin Kaya' and r ->> 'status' = 'pending' and r ->> 'byPlayer' = 'false') from jsonb_array_elements(public.coaching_overview() -> 'requests') r)
  and exists (select 1 from jsonb_array_elements(public.coaching_overview() -> 'requests') r where r ->> 'playerName' = 'Deniz Kaya' and r ->> 'note' like 'Hi Mert%'));
create temporary table req as select
  (select r ->> 'id' from jsonb_array_elements(public.coaching_overview() -> 'requests') r where r ->> 'playerName' = 'Deniz Kaya')::uuid as deniz,
  (select r ->> 'id' from jsonb_array_elements(public.coaching_overview() -> 'requests') r where r ->> 'playerName' = 'Ela Kaya')::uuid as ela;
grant select on req to authenticated;
select set_config('request.jwt.claims', '{"sub":"18181818-1818-1818-1818-181818181818"}', false) \g /dev/null
select public.qa('another coach cannot answer it', (public.coaching_answer((select deniz from req), 'accept') ->> 'error') = 'not_found');
select set_config('request.jwt.claims', '{"sub":"15151515-1515-1515-1515-151515151515"}', false) \g /dev/null
select public.qa('suggest changes: something must change', (public.coaching_answer((select deniz from req), 'counter', 10, 60, current_date + 7, null) ->> 'error') = 'no_change');
select public.qa('suggest changes: 8 sessions from a later date, with a note',
  (public.coaching_answer((select deniz from req), 'counter', 8, 60, current_date + 14, 'I have 8 slots before the winter tournaments.') ->> 'ok') = 'true');
select public.qa('suggest changes: still nothing to see until the family accepts', not public.can_see_player((select deniz from k)));
select public.qa('decline: with a message', (public.coaching_answer((select ela from req), 'decline', null, null, null, 'My junior group is full until February.') ->> 'ok') = 'true');
select public.qa('decline: answered once only', (public.coaching_answer((select ela from req), 'accept') ->> 'error') = 'closed');

select set_config('request.jwt.claims', '{"sub":"16161616-1616-1616-1616-161616161616"}', false) \g /dev/null
select public.qa('family: sees the suggestion (8 instead of 10, the later date) and the decline with its message',
  exists (select 1 from jsonb_array_elements(public.coaching_overview() -> 'requests') r where r ->> 'status' = 'countered'
          and (r -> 'counter' ->> 'sessions') = '8' and r ->> 'sessions' = '10' and (r -> 'counter' ->> 'note') like 'I have 8%')
  and exists (select 1 from jsonb_array_elements(public.coaching_overview() -> 'requests') r where r ->> 'status' = 'declined'
          and r ->> 'replyNote' like 'My junior group%'));
select public.qa('family: told in the notifications (suggested changes, declined)',
  (select count(*) from public.my_family_events() e where e.kind in ('coach_countered', 'coach_declined') and e.actor_name = 'Mert Aydın') = 2);
select public.qa('family: accepts the suggestion: a plan of 8 sessions', (public.coaching_answer((select deniz from req), 'accept') ->> 'ok') = 'true'
  and (select (p ->> 'sessions') = '8' and (p ->> 'used') = '0' from jsonb_array_elements(public.coaching_overview() -> 'plans') p) );
create temporary table plan as select (public.coaching_overview() -> 'plans' -> 0 ->> 'id')::uuid as id;
grant select on plan to authenticated;

select set_config('request.jwt.claims', '{"sub":"15151515-1515-1515-1515-151515151515"}', false) \g /dev/null
select public.qa('coach: now sees Deniz, still not Ela', public.can_see_player((select deniz from k)) and not public.can_see_player((select ela from k)));
select public.qa('coach: Deniz is in my players', (public.coaching_overview() -> 'plans' -> 0 ->> 'playerName') = 'Deniz Kaya');

-- ---------- the session counter ----------
select public.qa('log: a held session uses one', (public.coaching_log_session((select id from plan), current_date, 'held', 'Serve +1 patterns') ->> 'used') = '1');
select public.qa('log: "didn''t come" uses one', (public.coaching_log_session((select id from plan), current_date, 'no_show') ->> 'used') = '2');
select public.qa('log: cancelled does not', (public.coaching_log_session((select id from plan), current_date, 'cancelled') ->> 'used') = '2');
select public.qa('log: no future dates', (public.coaching_log_session((select id from plan), current_date + 5, 'held') ->> 'error') = 'bad_date');
select set_config('request.jwt.claims', '{"sub":"18181818-1818-1818-1818-181818181818"}', false) \g /dev/null
select public.qa('log: another coach cannot', (public.coaching_log_session((select id from plan), current_date, 'held') ->> 'error') = 'not_found');
select set_config('request.jwt.claims', '{"sub":"16161616-1616-1616-1616-161616161616"}', false) \g /dev/null
select public.qa('family: the counter shows 2 of 8 used, with the history',
  (select (p ->> 'used') = '2' and jsonb_array_length(p -> 'history') = 3 from jsonb_array_elements(public.coaching_overview() -> 'plans') p));
select public.qa('family: cannot log a session', (public.coaching_log_session((select id from plan), current_date, 'held') ->> 'error') = 'not_found');
select public.qa('family: told when a session was logged', (select count(*) from public.my_family_events() e where e.kind = 'session_logged') = 3);

-- ---------- goal ----------
select public.qa('goal: at most 3 areas', (public.coaching_set_goal((select id from plan), array['serve', 'forehand', 'backhand', 'return']) ->> 'error') = 'bad_areas');
select public.qa('goal: only known areas', (public.coaching_set_goal((select id from plan), array['juggling']) ->> 'error') = 'bad_areas');
select public.qa('goal: set', (public.coaching_set_goal((select id from plan), array['serve', 'confidence'], 'U14 Ankara Open', 'Nervous in tie-breaks.') ->> 'ok') = 'true');
select set_config('request.jwt.claims', '{"sub":"15151515-1515-1515-1515-151515151515"}', false) \g /dev/null
select public.qa('goal: the coach sees it', (public.coaching_overview() -> 'plans' -> 0 -> 'goal' ->> 'target') = 'U14 Ankara Open'
  and (public.coaching_overview() -> 'plans' -> 0 -> 'goal' -> 'areas') = '["serve", "confidence"]'::jsonb);
select public.qa('goal: the coach cannot change it', (public.coaching_set_goal((select id from plan), array['serve']) ->> 'error') = 'not_found');

-- ---------- more sessions ----------
select set_config('request.jwt.claims', '{"sub":"16161616-1616-1616-1616-161616161616"}', false) \g /dev/null
select public.qa('more sessions: asked', (public.coaching_more((select id from plan), 5, 90, 'Until the March tournament.') ->> 'ok') = 'true');
select public.qa('more sessions: shown on the plan while open', (public.coaching_overview() -> 'plans' -> 0 -> 'openMore' ->> 'sessions') = '5');
select set_config('request.jwt.claims', '{"sub":"15151515-1515-1515-1515-151515151515"}', false) \g /dev/null
select public.qa('more sessions: the coach accepts: 13 in all, 90 minutes from now on',
  (public.coaching_answer((select (r ->> 'id')::uuid from jsonb_array_elements(public.coaching_overview() -> 'requests') r where r ->> 'kind' = 'more'), 'accept') ->> 'ok') = 'true'
  and (public.coaching_overview() -> 'plans' -> 0 ->> 'sessions') = '13' and (public.coaching_overview() -> 'plans' -> 0 ->> 'minutes') = '90');

-- ---------- an adult player, cancel, expiry ----------
select set_config('request.jwt.claims', '{"sub":"17171717-1717-1717-1717-171717171717"}', false) \g /dev/null
select public.qa('adult player: asks for themselves', (public.coaching_request((select username from mert), array['17171717-1717-1717-1717-171717171717'], 1, 90, null, null) ->> 'ok') = 'true');
create temporary table creq as select (public.coaching_overview() -> 'requests' -> 0 ->> 'id')::uuid as id;
grant select on creq to authenticated;
select public.qa('adult player: cancels it', (public.coaching_cancel((select id from creq)) ->> 'ok') = 'true'
  and (public.coaching_overview() -> 'requests' -> 0 ->> 'status') = 'cancelled');
select public.qa('cancel: only once', (public.coaching_cancel((select id from creq)) ->> 'error') = 'closed');
select public.qa('adult player: asks again', (public.coaching_request((select username from mert), array['17171717-1717-1717-1717-171717171717'], 1, 90, null, null) ->> 'ok') = 'true');
reset role;
update public.coach_requests set expires_at = now() - interval '1 minute' where player_id = '17171717-1717-1717-1717-171717171717' and status = 'pending';
set role authenticated;
select public.qa('expiry: unanswered after 14 days, it reads "expired"', (public.coaching_overview() -> 'requests' -> 0 ->> 'status') = 'expired');
select set_config('request.jwt.claims', '{"sub":"15151515-1515-1515-1515-151515151515"}', false) \g /dev/null
select public.qa('expiry: the coach cannot accept it any more',
  (public.coaching_answer((select (r ->> 'id')::uuid from jsonb_array_elements(public.coaching_overview() -> 'requests') r where r ->> 'status' = 'expired'), 'accept') ->> 'error') = 'expired');
select set_config('request.jwt.claims', '{"sub":"17171717-1717-1717-1717-171717171717"}', false) \g /dev/null
select public.qa('expiry: a new request can be sent', (public.coaching_request((select username from mert), array['17171717-1717-1717-1717-171717171717'], 1, 90, null, null) ->> 'ok') = 'true');
select set_config('request.jwt.claims', '{"sub":"15151515-1515-1515-1515-151515151515"}', false) \g /dev/null
select public.qa('an adult player''s own request reads "from the player"',
  (select r ->> 'byPlayer' from jsonb_array_elements(public.coaching_overview() -> 'requests') r where r ->> 'status' = 'pending') = 'true');
select public.coaching_answer((select (r ->> 'id')::uuid from jsonb_array_elements(public.coaching_overview() -> 'requests') r where r ->> 'status' = 'pending'), 'accept') \g /dev/null
select public.qa('the last session: a plan of 1 is full after one', (public.coaching_log_session(
  (select (p ->> 'id')::uuid from jsonb_array_elements(public.coaching_overview() -> 'plans') p where p ->> 'playerName' = 'Can Demir'), current_date, 'held') ->> 'ok') = 'true'
  and (public.coaching_log_session(
  (select (p ->> 'id')::uuid from jsonb_array_elements(public.coaching_overview() -> 'plans') p where p ->> 'playerName' = 'Can Demir'), current_date, 'held') ->> 'error') = 'no_sessions_left');

-- ---------- invite link ----------
create temporary table ci1 as select public.coach_new_invite() as v;
create temporary table ci2 as select public.coach_new_invite() as v;
grant select on ci1, ci2 to authenticated, anon;
select public.qa('invite: a long link token; a new one replaces the old one',
  (select v ->> 'token' from ci2) ~ '^[0-9a-f]{64}$' and (public.coaching_overview() -> 'invite' ->> 'token') = (select v ->> 'token' from ci2));
set role anon;
select set_config('request.jwt.claims', '', false) \g /dev/null
select public.qa('invite page before signing in: the coach''s public profile, no username',
  (public.coach_invite_info((select v ->> 'token' from ci2)) -> 'coach' ->> 'name') = 'Mert Aydın'
  and (public.coach_invite_info((select v ->> 'token' from ci2)) -> 'coach' ->> 'username') is null);
select public.qa('invite page: the old link says expired', (public.coach_invite_info((select v ->> 'token' from ci1)) ->> 'error') = 'expired');
select public.qa('signed out: nothing else can be called', not has_function_privilege('anon', 'public.coach_invite_accept(text, text[])', 'execute')
  and not has_function_privilege('anon', 'public.coaching_overview()', 'execute'));
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"19191919-1919-1919-1919-191919191919"}', false) \g /dev/null
select public.qa('invite: a stranger cannot accept for someone else''s child', (public.coach_invite_accept((select v ->> 'token' from ci2), array[(select ela from k)]) ->> 'error') = 'not_family');
select public.qa('a stranger sees none of it', jsonb_array_length(public.coaching_overview() -> 'requests') = 0 and jsonb_array_length(public.coaching_overview() -> 'plans') = 0
  and (public.coaching_cancel((select deniz from req)) ->> 'error') = 'not_found');
select set_config('request.jwt.claims', '{"sub":"16161616-1616-1616-1616-161616161616"}', false) \g /dev/null
select public.qa('invite: the parent accepts for Ela: Mert is her coach at once, without a session count',
  (public.coach_invite_accept((select v ->> 'token' from ci2), array[(select ela from k)]) ->> 'added') = '1'
  and exists (select 1 from jsonb_array_elements(public.coaching_overview() -> 'plans') p where p ->> 'playerName' = 'Ela Kaya' and p -> 'sessions' = 'null'::jsonb));
select public.qa('invite: the link works for more than one person (until it expires)', (public.coach_invite_info((select v ->> 'token' from ci2)) ->> 'ok') = 'true');

-- ---------- ending a plan ----------
select public.qa('end: the family removes Mert as Ela''s coach',
  (public.coaching_end((select (p ->> 'id')::uuid from jsonb_array_elements(public.coaching_overview() -> 'plans') p where p ->> 'playerName' = 'Ela Kaya')) ->> 'ok') = 'true');
select set_config('request.jwt.claims', '{"sub":"15151515-1515-1515-1515-151515151515"}', false) \g /dev/null
select public.qa('end: the coach stops seeing Ela at once', not public.can_see_player((select ela from k)) and public.can_see_player((select deniz from k)));
select public.qa('end: the coach ends Deniz''s plan', (public.coaching_end((select id from plan)) ->> 'ok') = 'true');
select public.qa('end: and stops seeing Deniz', not public.can_see_player((select deniz from k)));
select set_config('request.jwt.claims', '{"sub":"16161616-1616-1616-1616-161616161616"}', false) \g /dev/null
select public.qa('end: notification "coach_ended"', (select count(*) from public.my_family_events() e where e.kind = 'coach_ended') = 1);
reset role;
select public.qa('nothing was deleted: plans are ended, sessions and requests stay',
  (select count(*) from public.coach_plans) = 3 and (select count(*) from public.coach_plans where ended_at is not null) = 2
  and (select count(*) from public.coach_sessions) = 4 and (select count(*) from public.coach_requests) = 6);
select public.qa('row security is on for every coaching table', (select bool_and(rowsecurity) from pg_tables where schemaname = 'public' and tablename like 'coach\_%'));
set role authenticated;
select public.qa('the tables are reached only through the functions',
  (select count(*) from public.coach_plans) = 0 and (select count(*) from public.coach_requests) = 0 and (select count(*) from public.coach_invites) = 0);
reset role;
