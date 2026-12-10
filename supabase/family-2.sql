-- 21GRAM Tennis · families, part 2 (run after test-results.sql). Safe to run more than once. Nothing is deleted.
--
--  * "Children they can follow": the admin chooses which children each other parent or guardian sees,
--    when inviting them and later. No choice (null) means every child, including children added later.
--    The admin always sees every child.
--  * The admin sees each parent's email, when they joined and who invited them.

alter table public.family_parents add column if not exists children text[];
alter table public.family_invites add column if not exists children text[];

-- A parent of the family this child belongs to, and allowed to follow this child.
create or replace function public.is_family_of(p_player text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_player is not null and exists (
    select 1 from public.family_children fc
    join public.family_parents fp on fp.family_id = fc.family_id
    where fc.player_id = p_player and fc.removed_at is null
      and fp.user_id = (select auth.uid()) and fp.removed_at is null
      and (fp.role = 'admin' or fp.children is null or p_player = any (fp.children)))
$$;

-- The children of a family a list allows (null = all), in the order they were added.
create or replace function public.family_children_of(p_family uuid, p_allowed text[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', fc.player_id, 'name', coalesce(d.data ->> 'name', ''), 'birthYear', d.data -> 'birthYear')
                            order by fc.added_at), '[]'::jsonb)
  from public.family_children fc left join public.docs d on d.path = 'academy/data/players/' || fc.player_id
  where fc.family_id = p_family and fc.removed_at is null and (p_allowed is null or fc.player_id = any (p_allowed))
$$;

-- A list of children kept to those still in the family; null stays null (all). An empty result is refused.
create or replace function public.family_clean_children(p_family uuid, p_children text[]) returns text[]
language sql stable security definer set search_path = '' as $$
  select case when p_children is null then null else (
    select array_agg(fc.player_id order by fc.added_at) from public.family_children fc
    where fc.family_id = p_family and fc.removed_at is null and fc.player_id = any (p_children)) end
$$;

create or replace function public.my_family() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_family uuid := public.ensure_family();
  v_admin boolean;
  v_mine text[];
begin
  if v_family is null then return null; end if;
  v_admin := public.is_family_admin();
  select fp.children into v_mine from public.family_parents fp where fp.family_id = v_family and fp.user_id = v_uid and fp.removed_at is null;
  return jsonb_build_object(
    'id', v_family,
    'admin', v_admin,
    'children', public.family_children_of(v_family, case when v_admin then null else v_mine end),
    'parents', coalesce((
      select jsonb_agg(jsonb_build_object('userId', fp.user_id, 'name', public.parent_name(fp.user_id), 'role', fp.role, 'you', fp.user_id = v_uid,
                                          'joinedAt', fp.joined_at)
             || case when v_admin then jsonb_build_object(
                  'children', to_jsonb(fp.children),
                  'email', (select u.email from auth.users u where u.id = fp.user_id),
                  'invitedBy', (select public.parent_name(i.created_by) from public.family_invites i
                                where i.family_id = v_family and i.used_by = fp.user_id order by i.used_at desc limit 1))
                else '{}'::jsonb end
             order by fp.role, fp.joined_at)
      from public.family_parents fp where fp.family_id = v_family and fp.removed_at is null), '[]'::jsonb),
    'invite', case when v_admin then (
      select jsonb_build_object('code', i.code, 'token', i.token, 'expiresAt', i.expires_at, 'children', to_jsonb(i.children))
      from public.family_invites i
      where i.family_id = v_family and i.used_at is null and i.revoked_at is null and i.expires_at > now()
      order by i.created_at desc limit 1) end);
end $$;

-- Before signing in (the invite link): who invites, to which children (first names). Needs the long token.
create or replace function public.family_invite_info(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v public.family_invites;
begin
  if char_length(coalesce(p_token, '')) < 40 then return jsonb_build_object('error', 'invalid'); end if;
  select * into v from public.family_invites i where i.token = p_token;
  if v.code is null then return jsonb_build_object('error', 'invalid'); end if;
  if v.used_at is not null or v.revoked_at is not null or v.expires_at <= now() then return jsonb_build_object('error', 'expired'); end if;
  return jsonb_build_object(
    'ok', true,
    'inviter', split_part(btrim(coalesce(public.parent_name(v.created_by), '')), ' ', 1),
    'children', (select coalesce(jsonb_agg(split_part(btrim(c ->> 'name'), ' ', 1)), '[]'::jsonb)
                 from jsonb_array_elements(public.family_children_of(v.family_id, v.children)) c),
    'expiresAt', v.expires_at);
end $$;

-- The same for the 6-character code typed on the sign-up screens (supabase/onboarding.sql has the checks).
create or replace function public.family_code_info(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_code text := upper(btrim(coalesce(p_code, '')));
  v public.family_invites;
begin
  if v_code !~ '^[A-Z0-9]{6}$' then return jsonb_build_object('error', 'invalid'); end if;
  if (select count(*) from public.family_code_lookups l where not l.ok and l.at > now() - interval '10 minutes') >= 50 then
    return jsonb_build_object('error', 'busy');
  end if;
  select * into v from public.family_invites i where i.code = v_code;
  if v.code is null or v.used_at is not null or v.revoked_at is not null or v.expires_at <= now() then
    insert into public.family_code_lookups (ok) values (false);
    return jsonb_build_object('error', case when v.code is null then 'invalid' else 'expired' end);
  end if;
  insert into public.family_code_lookups (ok) values (true);
  return jsonb_build_object(
    'ok', true,
    'inviter', split_part(btrim(coalesce(public.parent_name(v.created_by), '')), ' ', 1),
    'children', (select coalesce(jsonb_agg(split_part(btrim(c ->> 'name'), ' ', 1)), '[]'::jsonb)
                 from jsonb_array_elements(public.family_children_of(v.family_id, v.children)) c),
    'expiresAt', v.expires_at);
end $$;

-- A new invite for the children chosen (null = every child). The old code stops working.
drop function if exists public.family_new_invite();
create or replace function public.family_new_invite(p_children text[] default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid := public.ensure_family();
  v_code text;
  v_token text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  v_until timestamptz := now() + interval '7 days';
  v_children text[];
begin
  if v_family is null or not public.is_family_admin() then return jsonb_build_object('error', 'not_admin'); end if;
  v_children := public.family_clean_children(v_family, p_children);
  if p_children is not null and coalesce(cardinality(v_children), 0) = 0 then return jsonb_build_object('error', 'no_children'); end if;
  update public.family_invites set revoked_at = now() where family_id = v_family and used_at is null and revoked_at is null;
  v_code := public.new_family_code();
  insert into public.family_invites (code, token, family_id, created_by, expires_at, children)
    values (v_code, v_token, v_family, (select auth.uid()), v_until, v_children);
  return jsonb_build_object('ok', true, 'code', v_code, 'token', v_token, 'expiresAt', v_until, 'children', to_jsonb(v_children));
end $$;

-- Joining with an invite: as before, and the parent follows the invite's children.
create or replace function public.family_join(p_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v public.family_invites;
  v_mine uuid;
begin
  if v_uid is null then return jsonb_build_object('error', 'not_signed_in'); end if;
  if (select count(*) from public.family_invite_attempts a where a.user_id = v_uid and a.at > now() - interval '1 hour') >= 10 then
    return jsonb_build_object('error', 'too_many');
  end if;
  v := public.active_invite(p_key);
  if v.code is null then
    insert into public.family_invite_attempts (user_id) values (v_uid);
    return jsonb_build_object('error', 'invalid');
  end if;
  if not exists (select 1 from public.profiles p where p.user_id = v_uid and p.kind = 'family' and p.holder is distinct from 'player') then
    return jsonb_build_object('error', 'not_parent');
  end if;
  v_mine := public.my_family_id();
  if v_mine = v.family_id then return jsonb_build_object('ok', true, 'already', true); end if;
  if v_mine is not null then
    if exists (select 1 from public.family_children fc where fc.family_id = v_mine and fc.removed_at is null)
       or exists (select 1 from public.family_parents fp where fp.family_id = v_mine and fp.removed_at is null and fp.user_id <> v_uid) then
      return jsonb_build_object('error', 'already_in_family');
    end if;
    update public.family_parents set removed_at = now(), removed_by = v_uid where family_id = v_mine and user_id = v_uid and removed_at is null;
  end if;
  insert into public.family_parents (family_id, user_id, role, children) values (v.family_id, v_uid, 'parent', public.family_clean_children(v.family_id, v.children))
    on conflict (family_id, user_id) do update set role = 'parent', joined_at = now(), removed_at = null, removed_by = null, children = excluded.children;
  update public.family_invites set used_at = now(), used_by = v_uid where code = v.code;
  perform public.family_log(v.family_id, 'parent_joined', v_uid, null, public.parent_name(v_uid));
  return jsonb_build_object('ok', true, 'familyId', v.family_id);
end $$;

-- The admin changes which children another parent follows (null = every child, now and later).
create or replace function public.family_set_parent_children(p_user uuid, p_children text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid := public.my_family_id();
  v_children text[];
begin
  if v_family is null or not public.is_family_admin() then return jsonb_build_object('error', 'not_admin'); end if;
  if p_user = (select auth.uid()) then return jsonb_build_object('error', 'is_you'); end if;
  v_children := public.family_clean_children(v_family, p_children);
  if p_children is not null and coalesce(cardinality(v_children), 0) = 0 then return jsonb_build_object('error', 'no_children'); end if;
  update public.family_parents set children = v_children where family_id = v_family and user_id = p_user and removed_at is null;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- Notifications: only about children this parent follows.
create or replace function public.my_family_events()
returns table (id bigint, kind text, actor_name text, subject_name text, about_you boolean, created_at timestamptz, unseen boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_family uuid := public.my_family_id();
  v_since timestamptz;
  v_seen timestamptz;
begin
  if v_family is null then return; end if;
  select fp.joined_at into v_since from public.family_parents fp where fp.family_id = v_family and fp.user_id = v_uid and fp.removed_at is null;
  select s.seen_at into v_seen from public.family_seen s where s.user_id = v_uid;
  return query
    select e.id, e.kind, public.parent_name(e.actor), e.subject_name, e.subject_user = v_uid, e.created_at,
           e.created_at > coalesce(v_seen, '-infinity'::timestamptz)
    from public.family_events e
    where e.family_id = v_family and e.created_at >= v_since - interval '1 second' and e.actor is distinct from v_uid
      -- (a removed child's events still show to the parents who followed that child)
      and (e.subject_player is null or exists (
        select 1 from public.family_parents fp where fp.family_id = v_family and fp.user_id = v_uid and fp.removed_at is null
          and (fp.role = 'admin' or fp.children is null or e.subject_player = any (fp.children))))
    order by e.created_at desc
    limit 50;
end $$;

-- ---------- who may call what ----------
revoke all on function public.family_children_of(uuid, text[]), public.family_clean_children(uuid, text[]) from public, anon, authenticated;
revoke all on function public.family_new_invite(text[]), public.family_set_parent_children(uuid, text[]) from public, anon;
grant execute on function public.family_new_invite(text[]), public.family_set_parent_children(uuid, text[]) to authenticated;

-- ---------- a player's details are only changed by update_player_details ----------
-- The app writes whole player documents; the details answered at sign-up (date of birth, height,
-- rankings, VO2 max and its health consent) are kept as they are unless update_player_details, which
-- checks them, is the one changing them.
create or replace function public.keep_player_details() returns trigger
language plpgsql set search_path = '' as $$
declare
  keys text[] := array['birthDate', 'heightCm', 'weightKg', 'utr', 'itfJunior', 'itfPro', 'te12', 'te14', 'te16', 'motherCm', 'fatherCm',
                       'tour', 'tourSingles', 'tourDoubles', 'vo2max', 'healthConsent'];
  old_part jsonb := '{}'::jsonb;
begin
  if new.path not like 'academy/data/players/%' or coalesce(current_setting('app.player_details', true), '') = 'on' then return new; end if;
  if tg_op = 'UPDATE' then
    select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into old_part from jsonb_each(old.data) e where e.key = any (keys);
  end if;
  new.data := (coalesce(new.data, '{}'::jsonb) - keys) || old_part;
  return new;
end $$;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'docs_keep_player_details' and tgrelid = 'public.docs'::regclass) then
    create trigger docs_keep_player_details before insert or update on public.docs for each row execute function public.keep_player_details();
  end if;
end $$;

-- Same as in onboarding.sql, saying it is the one changing the details.
create or replace function public.update_player_details(p_player text, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  r jsonb;
  v_old jsonb;
  v_new jsonb;
begin
  if v_uid is null then return jsonb_build_object('error', 'not_signed_in'); end if;
  perform public.ensure_family();
  if not (public.is_family_of(p_player)
          or (p_player = v_uid::text and exists (select 1 from public.profiles p where p.user_id = v_uid and p.kind = 'family'))) then
    return jsonb_build_object('error', 'not_family');
  end if;
  select d.data into v_old from public.docs d where d.path = 'academy/data/players/' || p_player;
  if v_old is null then return jsonb_build_object('error', 'not_found'); end if;
  r := public.clean_player_extra(case when p_patch ? 'vo2max' and not p_patch ? 'healthConsent' and v_old ? 'healthConsent'
                                      then p_patch || jsonb_build_object('healthConsent', v_old -> 'healthConsent') else p_patch end);
  if r ? 'error' then return r; end if;
  v_new := v_old || (r -> 'clean');
  if (r -> 'clean') ? 'healthConsent' and coalesce((r -> 'clean' ->> 'healthConsent')::boolean, false) is not true then
    v_new := v_new - 'vo2max';
  end if;
  perform set_config('app.player_details', 'on', true);
  update public.docs set data = v_new where path = 'academy/data/players/' || p_player;
  perform set_config('app.player_details', '', true);
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.keep_player_details() from public, anon, authenticated;
