\set QUIET on
\set VERBOSITY terse
-- Runs after coaching-test.sql, with supabase/onboarding.sql applied on top (the upgrade path).
-- Uses the accounts coaching-test.sql made: coach Mert (1515…), family Aylin (1616…) with Deniz (her
-- account's own player) and Ela, adult player Can (1717…) and another family (1919…).

-- Test helpers (this throwaway database only): read a player's document and a profile's details.
create or replace function public.qa_player(p text) returns jsonb language sql volatile security definer set search_path = '' as
  $$ select d.data from public.docs d where d.path = 'academy/data/players/' || p $$;
create or replace function public.qa_details(u text) returns jsonb language sql volatile security definer set search_path = '' as
  $$ select p.details from public.profiles p where p.user_id = u::uuid $$;
grant execute on function public.qa_player(text), public.qa_details(text) to authenticated, anon;

set role authenticated;
select set_config('request.jwt.claims', '{"sub":"16161616-1616-1616-1616-161616161616"}', false) \g /dev/null
create temporary table k as select
  '16161616-1616-1616-1616-161616161616'::text as deniz,
  (select c ->> 'id' from jsonb_array_elements(public.my_family() -> 'children') c where c ->> 'name' = 'Ela Kaya') as ela;
grant select on k to authenticated, anon;

-- ---------- a child's answers ----------
create temporary table r1 as select public.update_player_details((select deniz from k), '{"birthDate":"2012-03-27","heightCm":152,"weightKg":41.25,"utr":5.4,"itfJunior":812,"te12":45,"motherCm":168,"fatherCm":181}'::jsonb) as r;
select public.qa('details: a parent saves a child''s date of birth, height, weight, hand and rankings', (select r ->> 'ok' from r1) = 'true'
  and (public.qa_player((select deniz from k)) ->> 'birthDate') = '2012-03-27'
  and (public.qa_player((select deniz from k)) ->> 'birthYear')::int = 2012
  and (public.qa_player((select deniz from k)) ->> 'weightKg')::numeric = 41.3);
select public.qa('details: and for a second child', (public.update_player_details((select ela from k), '{"heightCm":140,"tour":"wta"}'::jsonb) ->> 'ok') = 'true');
select public.qa('details: a date that does not exist is refused', (public.update_player_details((select ela from k), '{"birthDate":"2015-02-31"}'::jsonb) ->> 'error') = 'bad_birthDate');
select public.qa('details: a child younger than 3 is refused', (public.update_player_details((select ela from k), jsonb_build_object('birthDate', to_char(now(), 'YYYY-MM-DD'))) ->> 'error') = 'bad_birthDate');
select public.qa('details: numbers out of range are refused',
  (public.update_player_details((select ela from k), '{"heightCm":400}'::jsonb) ->> 'error') = 'bad_heightCm'
  and (public.update_player_details((select ela from k), '{"utr":"7"}'::jsonb) ->> 'error') = 'bad_utr'
  and (public.update_player_details((select ela from k), '{"tour":"itf"}'::jsonb) ->> 'error') = 'bad_tour');
create temporary table r2 as select public.update_player_details((select ela from k), '{"heightCm":141,"coachId":"x"}'::jsonb) as r;
select public.qa('details: keys the app does not know are ignored', (select r ->> 'ok' from r2) = 'true'
  and (public.qa_player((select ela from k)) ->> 'coachId') = '');
create temporary table r3 as select public.update_player_details((select ela from k), '{"tour":null}'::jsonb) as r;
select public.qa('details: null removes an answer', (select r ->> 'ok' from r3) = 'true'
  and (public.qa_player((select ela from k)) -> 'tour') = 'null'::jsonb);

-- ---------- health information ----------
select public.qa('health: VO2 max without the health consent is refused', (public.update_player_details((select ela from k), '{"vo2max":48}'::jsonb) ->> 'error') = 'health_consent_required');
create temporary table r4 as select public.update_player_details((select ela from k), '{"vo2max":48,"healthConsent":true}'::jsonb) as r;
select public.qa('health: with the consent it is kept', (select r ->> 'ok' from r4) = 'true'
  and (public.qa_player((select ela from k)) ->> 'vo2max')::numeric = 48);
select public.qa('health: the consent given before counts for a new VO2 max', (public.update_player_details((select ela from k), '{"vo2max":49.5}'::jsonb) ->> 'ok') = 'true');
create temporary table r5 as select public.update_player_details((select ela from k), '{"healthConsent":false}'::jsonb) as r;
select public.qa('health: taking the consent back removes VO2 max', (select r ->> 'ok' from r5) = 'true'
  and not (public.qa_player((select ela from k)) ? 'vo2max'));

-- ---------- who may ----------
select set_config('request.jwt.claims', '{"sub":"17171717-1717-1717-1717-171717171717"}', false) \g /dev/null
create temporary table r6 as select public.update_player_details('17171717-1717-1717-1717-171717171717', '{"heightCm":183,"hand":"left"}'::jsonb) as r;
select public.qa('details: an adult player saves their own', (select r ->> 'ok' from r6) = 'true'
  and (public.qa_player('17171717-1717-1717-1717-171717171717') ->> 'heightCm')::int = 183);
select public.qa('details: …but not another family''s child', (public.update_player_details((select ela from k), '{"heightCm":150}'::jsonb) ->> 'error') = 'not_family');
select set_config('request.jwt.claims', '{"sub":"15151515-1515-1515-1515-151515151515"}', false) \g /dev/null
select public.qa('details: a coach cannot change a player''s answers', (public.update_player_details((select deniz from k), '{"heightCm":150}'::jsonb) ->> 'error') = 'not_family');
select set_config('request.jwt.claims', '{"sub":"19191919-1919-1919-1919-191919191919"}', false) \g /dev/null
select public.qa('details: another family cannot either', (public.update_player_details((select deniz from k), '{"heightCm":150}'::jsonb) ->> 'error') = 'not_family');

-- ---------- a coach's profile ----------
select set_config('request.jwt.claims', '{"sub":"15151515-1515-1515-1515-151515151515"}', false) \g /dev/null
select public.update_my_profile_v2(null, null, '{"languages":"Turkish, English","coaches":"juniors,adults","certifications":"GPTCA, WTA, ITF Level 1","photo":"data:image/jpeg;base64,/9j/AAAA","tips":"yes"}'::jsonb, null, null) \g /dev/null
select public.qa('coach profile: languages, who they coach, a photo and the tips choice are kept',
  (public.qa_details('15151515-1515-1515-1515-151515151515') ->> 'languages') = 'Turkish, English'
  and (public.qa_details('15151515-1515-1515-1515-151515151515') ->> 'coaches') = 'juniors,adults'
  and (public.qa_details('15151515-1515-1515-1515-151515151515') ->> 'photo') = 'data:image/jpeg;base64,/9j/AAAA'
  and (public.qa_details('15151515-1515-1515-1515-151515151515') ->> 'tips') = 'yes'
  and (public.qa_details('15151515-1515-1515-1515-151515151515') ->> 'club') = 'Topspin Tennis Academy');
select public.update_my_profile_v2(null, null, '{"photo":"https://example.com/a.png"}'::jsonb, null, null) \g /dev/null
select public.qa('coach profile: a photo that is a link is not kept',
  (public.qa_details('15151515-1515-1515-1515-151515151515') ->> 'photo') = 'data:image/jpeg;base64,/9j/AAAA');

-- ---------- the family code before signing up ----------
select set_config('request.jwt.claims', '{"sub":"16161616-1616-1616-1616-161616161616"}', false) \g /dev/null
create temporary table inv9 as select public.family_new_invite() as v;
grant select on inv9 to authenticated, anon;
set role anon;
select set_config('request.jwt.claims', '', false) \g /dev/null
select public.qa('code: before signing up, the code shows who invites and the children',
  (public.family_code_info((select v ->> 'code' from inv9)) ->> 'inviter') = 'Aylin Kaya'
  and (public.family_code_info(lower((select v ->> 'code' from inv9))) -> 'children') = '["Deniz Kaya","Ela Kaya"]'::jsonb);
select public.qa('code: a wrong code is not found', (public.family_code_info('ZZZZZ9') ->> 'error') = 'invalid');
select public.qa('code: anything that is not 6 letters and numbers is refused at once', (public.family_code_info('abc') ->> 'error') = 'invalid');
select public.qa('code: the lookups table cannot be read', not has_table_privilege('anon', 'public.family_code_lookups', 'select'));
reset role;
insert into public.family_code_lookups (ok) select false from generate_series(1, 50);
set role anon;
select public.qa('code: after 50 wrong codes in 10 minutes nobody can try for a while', (public.family_code_info((select v ->> 'code' from inv9)) ->> 'error') = 'busy');
reset role;
update public.family_code_lookups set at = at - interval '1 hour';
set role anon;
select public.qa('code: …and can again later', (public.family_code_info((select v ->> 'code' from inv9)) ->> 'ok') = 'true');
select public.qa('signed out: the details cannot be changed', not has_function_privilege('anon', 'public.update_player_details(text, jsonb)', 'execute'));
reset role;
