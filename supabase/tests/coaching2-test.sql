\set QUIET on
\set VERBOSITY terse
-- Runs last, with supabase/coaching-2.sql applied on top. Mert (1515…) is the coach from coaching-test.sql.
reset role;
update public.profiles set details = details || '{"languages": "Turkish, English", "coaches": "juniors,adults"}'::jsonb
  where user_id = '15151515-1515-1515-1515-151515151515';
create temporary table m2 as select username from public.profiles where user_id = '15151515-1515-1515-1515-151515151515';
grant select on m2 to authenticated, anon;

set role authenticated;
select set_config('request.jwt.claims', '{"sub":"16161616-1616-1616-1616-161616161616"}', false) \g /dev/null
select public.qa('coach card: a family sees the languages and whom the coach coaches',
  (public.coach_profile((select username from m2)) ->> 'languages') = 'Turkish, English'
  and (public.coach_profile((select username from m2)) ->> 'coaches') = 'juniors,adults');
select public.qa('coach card: the rest of the profile is still there',
  (public.coach_profile((select username from m2)) ->> 'club') = 'Topspin Tennis Academy'
  and jsonb_typeof(public.coach_profile((select username from m2)) -> 'players') = 'array');
select public.qa('coach card: plans carry it too',
  coalesce((select bool_and(p -> 'coach' ? 'languages') from jsonb_array_elements(public.coaching_overview() -> 'plans') p), true));
select public.qa('coach card: the card itself stays private', not has_function_privilege('authenticated', 'public.coach_card(uuid)', 'execute'));
reset role;
