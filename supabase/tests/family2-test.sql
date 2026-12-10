\set QUIET on
\set VERBOSITY terse
-- Runs last, with supabase/family-2.sql applied on top. Aylin (1616…) is the admin of Deniz and Ela's
-- family (coaching-test.sql); Reza (2020…) is invited here for Deniz only.
reset role;
insert into auth.users (id, email) values ('20202020-2020-2020-2020-202020202020', 'reza.kaya@example.com') on conflict do nothing;
create or replace function public.qa_ids() returns table (deniz text, ela text) language sql security definer set search_path = '' as $$
  select '16161616-1616-1616-1616-161616161616'::text,
         (select fc.player_id from public.family_children fc join public.docs d on d.path = 'academy/data/players/' || fc.player_id
          where d.data ->> 'name' = 'Ela Kaya' and fc.removed_at is null limit 1) $$;
grant execute on function public.qa_ids() to authenticated, anon;

set role authenticated;
select set_config('request.jwt.claims', '{"sub":"16161616-1616-1616-1616-161616161616"}', false) \g /dev/null
create temporary table inv as select public.family_new_invite(array[(select deniz from public.qa_ids())]) as v;
grant select on inv to authenticated, anon;
select public.qa('access: the admin invites a parent for Deniz only', (select v ->> 'ok' from inv) = 'true'
  and (select v -> 'children' from inv) = jsonb_build_array((select deniz from public.qa_ids())));
select public.qa('access: an invite for children not in the family is refused',
  (public.family_new_invite(array['nobody']) ->> 'error') = 'no_children' and (public.family_new_invite(array[]::text[]) ->> 'error') = 'no_children');
select public.qa('access: …and the good invite still works', (public.my_family() -> 'invite' ->> 'code') = (select v ->> 'code' from inv));
select public.qa('access: the code shows only the children of the invite', (public.family_code_info((select v ->> 'code' from inv)) -> 'children') = '["Deniz"]'::jsonb
  and (public.family_invite_info((select v ->> 'token' from inv)) -> 'children') = '["Deniz"]'::jsonb);

select set_config('request.jwt.claims', '{"sub":"20202020-2020-2020-2020-202020202020"}', false) \g /dev/null
select public.qa('access: Reza signs up with the invite', (public.register_invited_parent((select v ->> 'code' from inv), 'Reza', 'Kaya', 'v1') ->> 'ok') = 'true');
select public.qa('access: Reza follows Deniz only', jsonb_array_length(public.my_family() -> 'children') = 1
  and (public.my_family() -> 'children' -> 0 ->> 'id') = (select deniz from public.qa_ids())
  and public.can_see_player((select deniz from public.qa_ids())) and not public.can_see_player((select ela from public.qa_ids())));
select public.qa('access: Reza cannot change Ela', (public.family_update_child((select ela from public.qa_ids()), '{"hand":"left"}'::jsonb) ->> 'error') is not null
  and (public.update_player_details((select ela from public.qa_ids()), '{"heightCm":150}'::jsonb) ->> 'error') = 'not_family');
select public.qa('access: a parent who is not the admin sees no emails', not (public.my_family() -> 'parents' -> 0 ? 'email'));
select public.qa('access: …and cannot choose who follows whom', (public.family_set_parent_children('16161616-1616-1616-1616-161616161616', null) ->> 'error') = 'not_admin');

select set_config('request.jwt.claims', '{"sub":"16161616-1616-1616-1616-161616161616"}', false) \g /dev/null
create temporary table rp as select p from jsonb_array_elements(public.my_family() -> 'parents') p where p ->> 'userId' = '20202020-2020-2020-2020-202020202020';
grant select on rp to authenticated, anon;
select public.qa('access: the admin sees Reza''s email, his children and who invited him',
  (select p ->> 'email' from rp) = 'reza.kaya@example.com'
  and (select p -> 'children' from rp) = jsonb_build_array((select deniz from public.qa_ids()))
  and (select p ->> 'invitedBy' from rp) = (select p2 ->> 'name' from jsonb_array_elements(public.my_family() -> 'parents') p2 where (p2 ->> 'you')::boolean));
select public.qa('access: the admin lets Reza follow every child', (public.family_set_parent_children('20202020-2020-2020-2020-202020202020', null) ->> 'ok') = 'true');
select public.qa('access: not an empty list, not herself',
  (public.family_set_parent_children('20202020-2020-2020-2020-202020202020', array[]::text[]) ->> 'error') = 'no_children'
  and (public.family_set_parent_children('16161616-1616-1616-1616-161616161616', null) ->> 'error') = 'is_you');

select set_config('request.jwt.claims', '{"sub":"20202020-2020-2020-2020-202020202020"}', false) \g /dev/null
select public.qa('access: Reza now sees both children', jsonb_array_length(public.my_family() -> 'children') = 2 and public.can_see_player((select ela from public.qa_ids())));

select set_config('request.jwt.claims', '{"sub":"16161616-1616-1616-1616-161616161616"}', false) \g /dev/null
select public.family_set_parent_children('20202020-2020-2020-2020-202020202020', array[(select ela from public.qa_ids())]) \g /dev/null
select set_config('request.jwt.claims', '{"sub":"20202020-2020-2020-2020-202020202020"}', false) \g /dev/null
select public.qa('access: then Ela only', jsonb_array_length(public.my_family() -> 'children') = 1 and not public.can_see_player((select deniz from public.qa_ids())));

-- ---------- your profile: phone and family notifications ----------
select set_config('request.jwt.claims', '{"sub":"16161616-1616-1616-1616-161616161616"}', false) \g /dev/null
select public.update_my_profile_v2(null, null, '{"phone":"+33 6 12 34 56 78","familyActivity":"off"}'::jsonb, null, null) \g /dev/null
select public.qa('profile: a phone number and "family activity off" are kept',
  (public.qa_details('16161616-1616-1616-1616-161616161616') ->> 'phone') = '+33 6 12 34 56 78'
  and (public.qa_details('16161616-1616-1616-1616-161616161616') ->> 'familyActivity') = 'off');
select public.update_my_profile_v2(null, null, '{"phone":"call me <b>","familyActivity":"on"}'::jsonb, null, null) \g /dev/null
select public.qa('profile: a phone that is not a number is ignored, "on" removes the choice',
  (public.qa_details('16161616-1616-1616-1616-161616161616') ->> 'phone') = '+33 6 12 34 56 78'
  and not (public.qa_details('16161616-1616-1616-1616-161616161616') ? 'familyActivity'));
reset role;
select public.qa('signed out: the new functions cannot be called', not has_function_privilege('anon', 'public.family_set_parent_children(uuid, text[])', 'execute')
  and not has_function_privilege('anon', 'public.family_new_invite(text[])', 'execute')
  and not has_function_privilege('authenticated', 'public.family_children_of(uuid, text[])', 'execute'));

-- ---------- details survive the app writing the whole player ----------
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"16161616-1616-1616-1616-161616161616"}', false) \g /dev/null
select public.update_player_details('16161616-1616-1616-1616-161616161616', '{"heightCm":155,"healthConsent":true,"vo2max":50}'::jsonb) \g /dev/null
-- (as the database owner: the trigger holds for everyone)
reset role;
update public.docs set data = (data - 'heightCm' - 'vo2max') || '{"goals":"serve"}'::jsonb where path = 'academy/data/players/16161616-1616-1616-1616-161616161616';
select public.qa('details: writing the whole player keeps the details and saves the rest',
  (public.qa_player('16161616-1616-1616-1616-161616161616') ->> 'heightCm')::int = 155
  and (public.qa_player('16161616-1616-1616-1616-161616161616') ->> 'vo2max')::numeric = 50
  and (public.qa_player('16161616-1616-1616-1616-161616161616') ->> 'goals') = 'serve');
update public.docs set data = data || '{"vo2max":90,"healthConsent":false}'::jsonb where path = 'academy/data/players/16161616-1616-1616-1616-161616161616';
select public.qa('details: …and the details cannot be changed that way',
  (public.qa_player('16161616-1616-1616-1616-161616161616') ->> 'vo2max')::numeric = 50
  and (public.qa_player('16161616-1616-1616-1616-161616161616') ->> 'healthConsent')::boolean);
set role authenticated;
select public.qa('details: update_player_details still changes them', (public.update_player_details('16161616-1616-1616-1616-161616161616', '{"heightCm":156}'::jsonb) ->> 'ok') = 'true'
  and (public.qa_player('16161616-1616-1616-1616-161616161616') ->> 'heightCm')::int = 156);
reset role;
