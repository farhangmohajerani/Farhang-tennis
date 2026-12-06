\set QUIET on
\set VERBOSITY terse
-- Runs after social3-test.sql, with supabase/family.sql applied on top (the upgrade path).
-- Accounts from social3-test.sql: bbbb… family "Yaman Rad" (with its own player), aaaa… coach Sara.

insert into auth.users (id, email) values
 ('12121212-1212-1212-1212-121212121212', 'reza.parent@example.com'),
 ('13131313-1313-1313-1313-131313131313', 'other.family@example.com'),
 ('14141414-1414-1414-1414-141414141414', 'guesser@example.com');

set role authenticated;
-- ---------- an older family account becomes a family ----------
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"}', false) \g /dev/null
select public.qa('family: an older family account gets a family, with its player as the first child and itself as admin',
  (public.my_family() ->> 'admin') = 'true'
  and jsonb_array_length(public.my_family() -> 'children') = 1
  and (public.my_family() -> 'children' -> 0 ->> 'id') = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
  and jsonb_array_length(public.my_family() -> 'parents') = 1);
select public.my_family() \g /dev/null
reset role;
select public.qa('family: asking again does not make a second family', (select count(*) from public.families) = 1);
set role authenticated;
select public.qa('family: the admin still sees their player', public.can_see_player('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'));

-- ---------- children ----------
select public.qa('family: a child needs both names', (public.family_add_child('Ela', '', 2016) ->> 'error') = 'bad_name');
select public.qa('family: a child''s birth year must be plausible', (public.family_add_child('Ela', 'Rad', 1950) ->> 'error') = 'bad_year');
select public.qa('family: a second child is added', (public.family_add_child('  Ela ', 'Rad', 2016) ->> 'ok') = 'true');
create temporary table kid as select (public.my_family() -> 'children' -> 1 ->> 'id') as id;
grant select on kid to authenticated;
select public.qa('family: the new child has a "kid-" id (not an account id)', (select id from kid) ~ '^kid-[0-9a-f]{32}$');
select public.qa('family: the new child''s profile is stored tidy', (select data ->> 'name' from public.docs where path = 'academy/data/players/' || (select id from kid)) = 'Ela Rad');
select public.qa('family: the parent sees the new child', public.can_see_player((select id from kid)));
select public.qa('family: the parent edits the child''s profile', (public.family_update_child((select id from kid), '{"hand":"left","backhand":"two"}'::jsonb) ->> 'ok') = 'true');
select public.qa('family: the edit is saved', (select data ->> 'hand' from public.docs where path = 'academy/data/players/' || (select id from kid)) = 'left');
select public.qa('family: a bad answer is refused', (public.family_update_child((select id from kid), '{"hand":"both"}'::jsonb) ->> 'error') = 'bad_hand');
select public.qa('family: the parent''s own name is kept in the profile', (public.update_my_profile_v2(null, null, '{"parentName":"Aylin Rad"}'::jsonb, null, null) ->> 'ok') = 'true');

-- ---------- invites ----------
create temporary table inv1 as select public.family_new_invite() as v;
create temporary table inv2 as select public.family_new_invite() as v;
grant select on inv1, inv2 to authenticated, anon;
select public.qa('invite: a 6-character code without look-alikes and a long link token',
  (select v ->> 'code' from inv2) ~ '^[A-HJKMNP-Z2-9]{6}$' and (select v ->> 'token' from inv2) ~ '^[0-9a-f]{64}$');
select public.qa('invite: a new code replaces the old one', (select v ->> 'code' from inv1) <> (public.my_family() -> 'invite' ->> 'code'));
select public.qa('invite: the admin sees the active code', (public.my_family() -> 'invite' ->> 'code') = (select v ->> 'code' from inv2));

set role anon;
select set_config('request.jwt.claims', '', false) \g /dev/null
select public.qa('invite link before signing in: who invites and the children''s first names',
  (public.family_invite_info((select v ->> 'token' from inv2)) ->> 'inviter') = 'Aylin'
  and (public.family_invite_info((select v ->> 'token' from inv2)) -> 'children') = '["Yaman","Ela"]'::jsonb);
select public.qa('invite link: the short code shows nothing (it can be guessed)', (public.family_invite_info((select v ->> 'code' from inv2)) ->> 'error') = 'invalid');
select public.qa('invite link: an old link says expired', (public.family_invite_info((select v ->> 'token' from inv1)) ->> 'error') = 'expired');
select public.qa('signed out: nothing else can be called', not has_function_privilege('anon', 'public.family_join(text)', 'execute')
  and not has_function_privilege('anon', 'public.my_family()', 'execute'));
set role authenticated;

-- ---------- the second parent signs up from the invite ----------
select set_config('request.jwt.claims', '{"sub":"12121212-1212-1212-1212-121212121212"}', false) \g /dev/null
select public.qa('second parent: consent is needed', (public.register_invited_parent((select v ->> 'code' from inv2), 'Reza', 'Rad', '') ->> 'error') = 'consent_required');
select public.qa('second parent: a stale code is refused and no profile is made',
  (public.register_invited_parent((select v ->> 'code' from inv1), 'Reza', 'Rad', 'privacy-2026-11b') ->> 'error') = 'invalid'
  and not exists (select 1 from public.profiles where user_id = '12121212-1212-1212-1212-121212121212'));
select public.qa('second parent: signs up with the code typed in lower case', (public.register_invited_parent(lower((select v ->> 'code' from inv2)), 'Reza', 'Rad', 'privacy-2026-11b') ->> 'ok') = 'true');
select public.qa('second parent: a parent profile without a player of their own',
  (public.my_profile() ->> 'holder') = 'parent' and (public.my_profile() ->> 'discoverable') = 'false'
  and not exists (select 1 from public.docs where path = 'academy/data/players/12121212-1212-1212-1212-121212121212'));
select public.qa('second parent: in the family, not admin, sees both children',
  (public.my_family() ->> 'admin') = 'false' and jsonb_array_length(public.my_family() -> 'parents') = 2
  and public.can_see_player('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb') and public.can_see_player((select id from kid)));
select public.qa('second parent: reads the children''s documents', (select count(*) from public.docs where path like 'academy/data/players/%' and (data ->> 'name') in ('Yaman Rad-Ahmadi', 'Ela Rad')) = 2);
select public.qa('second parent: sees no invite code', (public.my_family() -> 'invite') = 'null'::jsonb or (public.my_family() -> 'invite') is null);
select public.qa('second parent: may edit a child', (public.family_update_child((select id from kid), '{"level":"beginner"}'::jsonb) ->> 'ok') = 'true');
select public.qa('second parent: may add a child', (public.family_add_child('Can', 'Rad', 2018) ->> 'ok') = 'true');
select public.qa('second parent: may not invite, remove a parent or a child',
  (public.family_new_invite() ->> 'error') = 'not_admin'
  and (public.family_remove_parent('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb') ->> 'error') = 'not_admin'
  and (public.family_remove_child((select id from kid)) ->> 'error') = 'not_admin');
select public.qa('invite: works once', (public.family_join((select v ->> 'code' from inv2)) ->> 'error') = 'invalid');

-- ---------- others ----------
select set_config('request.jwt.claims', '{"sub":"13131313-1313-1313-1313-131313131313"}', false) \g /dev/null
select public.register_profile_v3('Deniz', 'Ak', 'family', 'privacy-2026-11b') \g /dev/null
select public.my_family() \g /dev/null
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"}', false) \g /dev/null
create temporary table inv3 as select public.family_new_invite() as v;
grant select on inv3 to authenticated;
select set_config('request.jwt.claims', '{"sub":"13131313-1313-1313-1313-131313131313"}', false) \g /dev/null
select public.qa('another family with its own child cannot join (nothing is merged)', (public.family_join((select v ->> 'code' from inv3)) ->> 'error') = 'already_in_family');
select public.qa('another family does not see the children', not public.can_see_player((select id from kid))
  and not exists (select 1 from public.docs where path = 'academy/data/players/' || (select id from kid)));

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"}', false) \g /dev/null
select public.qa('a coach does not see a family''s new child', not public.can_see_player((select id from kid)));

select set_config('request.jwt.claims', '{"sub":"14141414-1414-1414-1414-141414141414"}', false) \g /dev/null
do $$ begin for i in 1..10 loop perform public.family_join('ZZZZZ' || i); end loop; end $$;
select public.qa('wrong codes: at most 10 an hour, then even a right code waits', (public.family_join((select v ->> 'code' from inv3)) ->> 'error') = 'too_many');

-- ---------- notifications ----------
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"}', false) \g /dev/null
select public.qa('notifications: the admin sees Reza joined and added a child, as new',
  (select count(*) from public.my_family_events() e where e.kind = 'parent_joined' and e.subject_name = 'Reza Rad' and e.unseen) = 1
  and (select count(*) from public.my_family_events() e where e.kind = 'child_added' and e.subject_name = 'Can Rad' and e.actor_name = 'Reza Rad') = 1);
select public.qa('notifications: one''s own actions are not listed', not exists (select 1 from public.my_family_events() e where e.subject_name = 'Ela Rad'));
select public.family_mark_seen() \g /dev/null
select public.qa('notifications: opened = no longer new', not exists (select 1 from public.my_family_events() e where e.unseen));

-- ---------- removing (nothing is deleted) ----------
select public.qa('remove child: the admin removes Ela', (public.family_remove_child((select id from kid)) ->> 'ok') = 'true');
reset role;
select public.qa('remove child: Ela''s data stays, the row is stamped', exists (select 1 from public.docs where path = 'academy/data/players/' || (select id from kid))
  and (select removed_at is not null from public.family_children where player_id = (select id from kid)));
set role authenticated;
select public.qa('remove child: no longer in the family', jsonb_array_length(public.my_family() -> 'children') = 2 and not public.can_see_player((select id from kid)));
select set_config('request.jwt.claims', '{"sub":"12121212-1212-1212-1212-121212121212"}', false) \g /dev/null
select public.qa('remove child: the other parent no longer sees Ela', not public.can_see_player((select id from kid)));
select public.qa('leave: a parent leaves the family', (public.family_leave() ->> 'ok') = 'true' and public.my_family() is null);
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"}', false) \g /dev/null
select public.qa('Reza left: the admin is told', exists (select 1 from public.my_family_events() e where e.kind = 'parent_left' and e.subject_name = 'Reza Rad'));
select public.qa('Reza left: he no longer sees the children', (select count(*) from public.family_parents where user_id = '12121212-1212-1212-1212-121212121212' and removed_at is null) = 0);
select public.qa('the admin must hand over before leaving', (public.family_leave() ->> 'error') = 'admin_must_hand_over');
select public.qa('the admin cannot remove themself', (public.family_remove_parent('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb') ->> 'error') = 'is_you');

-- Reza comes back with a new invite; then the admin role is handed to him, then he removes the first admin.
create temporary table inv4 as select public.family_new_invite() as v;
grant select on inv4 to authenticated;
select set_config('request.jwt.claims', '{"sub":"12121212-1212-1212-1212-121212121212"}', false) \g /dev/null
select public.qa('a parent who left can join again with a new invite', (public.family_join((select v ->> 'code' from inv4)) ->> 'ok') = 'true');
select public.qa('back in: sees the children again', public.can_see_player('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'));
reset role;
select public.qa('a parent who left does not get a family of their own', (select count(*) from public.families) = 2);
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"}', false) \g /dev/null
select public.qa('hand over: the admin makes Reza admin', (public.family_make_admin('12121212-1212-1212-1212-121212121212') ->> 'ok') = 'true'
  and (public.my_family() ->> 'admin') = 'false');
select set_config('request.jwt.claims', '{"sub":"12121212-1212-1212-1212-121212121212"}', false) \g /dev/null
select public.qa('hand over: Reza is admin', (public.my_family() ->> 'admin') = 'true');
reset role;
select public.qa('hand over: one admin only', (select count(*) from public.family_parents fp join public.family_parents me on me.family_id = fp.family_id
  where me.user_id = '12121212-1212-1212-1212-121212121212' and me.removed_at is null and fp.role = 'admin' and fp.removed_at is null) = 1);
set role authenticated;
select public.qa('remove parent: the new admin removes the first one', (public.family_remove_parent('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb') ->> 'ok') = 'true');
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"}', false) \g /dev/null
select public.qa('remove parent: access ends at once, no new family is made',
  not public.can_see_player('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb') and public.my_family() is null
  and (select count(*) from public.docs where path = 'academy/data/players/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb') = 0);
reset role;
select public.qa('removed parent: the row stays, stamped', (select removed_at is not null and removed_by = '12121212-1212-1212-1212-121212121212'
  from public.family_parents where user_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' and family_id = (select family_id from public.family_parents where user_id = '12121212-1212-1212-1212-121212121212' and removed_at is null)));
select public.qa('nothing was deleted: every family row is still there', (select count(*) from public.family_parents) = 3 and (select count(*) from public.family_children) = 4);
select public.qa('row security is on for every family table', (select bool_and(rowsecurity) from pg_tables where schemaname = 'public' and tablename like 'famil%'));
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"12121212-1212-1212-1212-121212121212"}', false) \g /dev/null
select public.qa('the tables are reached only through the functions (the admin reads no row directly)',
  (select count(*) from public.families) = 0 and (select count(*) from public.family_parents) = 0 and (select count(*) from public.family_invites) = 0);
reset role;
