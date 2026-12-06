-- Families (21GRAM build step 2): several children and several parents or guardians per family.
-- Run after social-3.sql. Only new tables and functions, plus a new body for can_see_player (same
-- signature). Nothing is ever deleted: removing a child or a parent stamps removed_at and access ends at
-- once; the data stays and the academy can restore it.
--
-- Who is who
--   * One parent is the family's admin: the only one who invites and removes parents, removes children
--     and hands the admin role to another parent.
--   * Every parent of the family sees every child of the family (training, matches, progress) and can add
--     a child or edit a child's profile.
--   * An account that signed up as a family before this file keeps its player (its own account id) as the
--     family's first child; the family is made the first time the app asks (my_family).
--   * Children added later have ids "kid-…" (not account ids), so coach access to them goes only through
--     the coach rules of a later step, never through the old one-player-per-account connections.

-- ---------- tables ----------

create table if not exists public.families (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null,
  created_at timestamptz not null default now()
);

create table if not exists public.family_parents (
  family_id uuid not null references public.families (id),
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('admin', 'parent')),
  joined_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by uuid,
  primary key (family_id, user_id)
);
-- One family at a time per parent, one admin per family.
create unique index if not exists family_parents_one_active on public.family_parents (user_id) where removed_at is null;
create unique index if not exists family_parents_one_admin on public.family_parents (family_id) where role = 'admin' and removed_at is null;

create table if not exists public.family_children (
  family_id uuid not null references public.families (id),
  player_id text not null,
  added_by uuid,
  added_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by uuid,
  primary key (family_id, player_id)
);
create unique index if not exists family_children_one_active on public.family_children (player_id) where removed_at is null;

-- An invite: a 6-character code to type in the app, and a long token for the link. Works once, 7 days.
create table if not exists public.family_invites (
  code text primary key,
  token text not null unique,
  family_id uuid not null references public.families (id),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  used_at timestamptz,
  used_by uuid,
  revoked_at timestamptz
);
create index if not exists family_invites_family_idx on public.family_invites (family_id);

-- Wrong codes typed by a signed-in person (at most 10 an hour).
create table if not exists public.family_invite_attempts (
  user_id uuid not null,
  at timestamptz not null default now()
);
create index if not exists family_invite_attempts_idx on public.family_invite_attempts (user_id, at);

-- What happened in the family, for the notifications page.
create table if not exists public.family_events (
  id bigint generated always as identity primary key,
  family_id uuid not null references public.families (id),
  kind text not null check (kind in ('parent_joined', 'parent_removed', 'parent_left', 'child_added', 'child_removed', 'admin_changed',
    -- written by supabase/coaching.sql
    'coach_accepted', 'coach_countered', 'coach_declined', 'coach_ended', 'session_logged')),
  actor uuid,
  subject_user uuid,
  subject_player text,
  subject_name text,
  created_at timestamptz not null default now()
);
create index if not exists family_events_family_idx on public.family_events (family_id, created_at desc);

-- When each person last opened their notifications.
create table if not exists public.family_seen (
  user_id uuid primary key references auth.users (id) on delete cascade,
  seen_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['families', 'family_parents', 'family_children', 'family_invites', 'family_invite_attempts', 'family_events', 'family_seen'] loop
    execute format('alter table public.%I enable row level security', t);
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'no_direct_access') then
      execute format('create policy no_direct_access on public.%I for all to authenticated using (false) with check (false)', t);
    end if;
  end loop;
end $$;

-- ---------- helpers ----------

create or replace function public.my_family_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select fp.family_id from public.family_parents fp where fp.user_id = (select auth.uid()) and fp.removed_at is null
$$;

create or replace function public.is_family_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.family_parents fp where fp.user_id = (select auth.uid()) and fp.removed_at is null and fp.role = 'admin')
$$;

-- A parent of the family this child belongs to.
create or replace function public.is_family_of(p_player text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_player is not null and exists (
    select 1 from public.family_children fc
    join public.family_parents fp on fp.family_id = fc.family_id
    where fc.player_id = p_player and fc.removed_at is null
      and fp.user_id = (select auth.uid()) and fp.removed_at is null)
$$;

-- New body, same signature: a family sees every child of their family. An account's own player that is
-- not in a family yet (before my_family first runs) stays visible to it as before.
create or replace function public.can_see_player(p_player text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_player is not null and (
    (p_player = (select auth.uid())::text and not exists (select 1 from public.family_children fc where fc.player_id = p_player))
    or public.is_family_of(p_player)
    or public.can_coach_player(p_player))
$$;

create or replace function public.family_log(p_family uuid, p_kind text, p_user uuid, p_player text, p_name text) returns void
language sql security definer set search_path = '' as $$
  insert into public.family_events (family_id, kind, actor, subject_user, subject_player, subject_name)
  values (p_family, p_kind, (select auth.uid()), p_user, p_player, p_name)
$$;

-- A parent's own name (the family sign-up asks the child's name; the parent adds theirs in the profile).
create or replace function public.parent_name(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(btrim(p.details ->> 'parentName'), ''), case when p.holder is distinct from 'parent' or not exists (
           select 1 from public.docs d where d.path = 'academy/data/players/' || p_user::text) then p.display_name end)
  from public.profiles p where p.user_id = p_user
$$;

-- A family account from before this file: its player becomes the first child of a new family, once.
create or replace function public.ensure_family() returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_family uuid := public.my_family_id();
begin
  if v_uid is null or v_family is not null then return v_family; end if;
  if not exists (select 1 from public.profiles p where p.user_id = v_uid and p.kind = 'family' and p.holder is distinct from 'player') then return null; end if;
  -- Someone who was in a family and left it (or was removed) does not get a new one by themselves.
  if exists (select 1 from public.family_parents fp where fp.user_id = v_uid) then return null; end if;
  insert into public.families (created_by) values (v_uid) returning id into v_family;
  insert into public.family_parents (family_id, user_id, role) values (v_family, v_uid, 'admin');
  if exists (select 1 from public.docs d where d.path = 'academy/data/players/' || v_uid::text)
     and not exists (select 1 from public.family_children fc where fc.player_id = v_uid::text and fc.removed_at is null) then
    insert into public.family_children (family_id, player_id, added_by) values (v_family, v_uid::text, v_uid);
  end if;
  return v_family;
end $$;

-- 6 characters without look-alikes (no 0/O, 1/I/L), from the random part of gen_random_uuid().
create or replace function public.new_family_code() returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  a constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v text;
  b bytea;
begin
  loop
    b := uuid_send(gen_random_uuid());
    v := '';
    for i in 0..5 loop
      v := v || substr(a, 1 + get_byte(b, i) % 31, 1);
    end loop;
    exit when not exists (select 1 from public.family_invites where code = v);
  end loop;
  return v;
end $$;

create or replace function public.active_invite(p_key text) returns public.family_invites
language sql stable security definer set search_path = '' as $$
  select i.* from public.family_invites i
  where (i.code = upper(btrim(coalesce(p_key, ''))) or i.token = btrim(coalesce(p_key, '')))
    and i.used_at is null and i.revoked_at is null and i.expires_at > now()
  limit 1
$$;

-- ---------- reading the family ----------

create or replace function public.my_family() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_family uuid := public.ensure_family();
  v_admin boolean;
begin
  if v_family is null then return null; end if;
  v_admin := public.is_family_admin();
  return jsonb_build_object(
    'id', v_family,
    'admin', v_admin,
    'children', coalesce((
      select jsonb_agg(jsonb_build_object('id', fc.player_id, 'name', coalesce(d.data ->> 'name', ''), 'birthYear', d.data -> 'birthYear') order by fc.added_at)
      from public.family_children fc left join public.docs d on d.path = 'academy/data/players/' || fc.player_id
      where fc.family_id = v_family and fc.removed_at is null), '[]'::jsonb),
    'parents', coalesce((
      select jsonb_agg(jsonb_build_object('userId', fp.user_id, 'name', public.parent_name(fp.user_id), 'role', fp.role, 'you', fp.user_id = v_uid, 'joinedAt', fp.joined_at)
             order by fp.role, fp.joined_at)
      from public.family_parents fp where fp.family_id = v_family and fp.removed_at is null), '[]'::jsonb),
    'invite', case when v_admin then (
      select jsonb_build_object('code', i.code, 'token', i.token, 'expiresAt', i.expires_at)
      from public.family_invites i
      where i.family_id = v_family and i.used_at is null and i.revoked_at is null and i.expires_at > now()
      order by i.created_at desc limit 1) end);
end $$;

-- Before signing in (the invite link): who invites, to which children. Needs the long token, never the code.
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
    'inviter', split_part(coalesce(public.parent_name(v.created_by), ''), ' ', 1),
    'children', coalesce((
      select jsonb_agg(split_part(coalesce(d.data ->> 'name', ''), ' ', 1) order by fc.added_at)
      from public.family_children fc left join public.docs d on d.path = 'academy/data/players/' || fc.player_id
      where fc.family_id = v.family_id and fc.removed_at is null), '[]'::jsonb),
    'expiresAt', v.expires_at);
end $$;

-- ---------- children ----------

create or replace function public.family_add_child(p_first text, p_last text, p_birth_year int default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_family uuid := public.ensure_family();
  v_first text := btrim(regexp_replace(coalesce(p_first, ''), '\s+', ' ', 'g'));
  v_last text := btrim(regexp_replace(coalesce(p_last, ''), '\s+', ' ', 'g'));
  v_year int := extract(year from now())::int;
  v_id text := 'kid-' || replace(gen_random_uuid()::text, '-', '');
begin
  if v_family is null then return jsonb_build_object('error', 'not_family'); end if;
  if char_length(v_first) not between 1 and 40 or char_length(v_last) not between 1 and 40 then return jsonb_build_object('error', 'bad_name'); end if;
  if p_birth_year is not null and p_birth_year not between v_year - 25 and v_year - 3 then return jsonb_build_object('error', 'bad_year'); end if;
  if (select count(*) from public.family_children fc where fc.family_id = v_family and fc.removed_at is null) >= 10 then
    return jsonb_build_object('error', 'too_many');
  end if;
  insert into public.docs (path, data) values ('academy/data/players/' || v_id, jsonb_build_object(
    'id', v_id, 'name', v_first || ' ' || v_last,
    'birthYear', p_birth_year, 'level', null, 'hand', null, 'backhand', null,
    'coachId', '', 'parentId', '', 'parentIds', '[]'::jsonb, 'goals', '',
    'familyId', v_family::text, 'aiConsent', false, 'createdBy', v_uid::text));
  insert into public.family_children (family_id, player_id, added_by) values (v_family, v_id, v_uid);
  perform public.family_log(v_family, 'child_added', null, v_id, v_first || ' ' || v_last);
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

-- A child's profile, by any parent of the family (the same checks as family_update_player).
create or replace function public.family_update_child(p_player text, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_year int := extract(year from now())::int;
  v_clean jsonb := '{}'::jsonb;
  v_name text;
begin
  perform public.ensure_family();
  if v_uid is null or not public.is_family_of(p_player) then return jsonb_build_object('error', 'not_family'); end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then return jsonb_build_object('error', 'bad_patch'); end if;
  if p_patch ? 'name' then
    v_name := btrim(regexp_replace(coalesce(p_patch ->> 'name', ''), '\s+', ' ', 'g'));
    if char_length(v_name) not between 1 and 81 then return jsonb_build_object('error', 'bad_name'); end if;
    v_clean := v_clean || jsonb_build_object('name', v_name);
  end if;
  if p_patch ? 'birthYear' then
    if jsonb_typeof(p_patch -> 'birthYear') <> 'number' or (p_patch ->> 'birthYear')::numeric not between v_year - 90 and v_year - 3 then
      return jsonb_build_object('error', 'bad_year');
    end if;
    v_clean := v_clean || jsonb_build_object('birthYear', (p_patch ->> 'birthYear')::int);
  end if;
  if p_patch ? 'level' then
    if p_patch ->> 'level' not in ('beginner', 'intermediate', 'advanced', 'professional') then return jsonb_build_object('error', 'bad_level'); end if;
    v_clean := v_clean || jsonb_build_object('level', p_patch ->> 'level');
  end if;
  if p_patch ? 'hand' then
    if p_patch ->> 'hand' not in ('right', 'left') then return jsonb_build_object('error', 'bad_hand'); end if;
    v_clean := v_clean || jsonb_build_object('hand', p_patch ->> 'hand');
  end if;
  if p_patch ? 'backhand' then
    if p_patch ->> 'backhand' not in ('one', 'two') then return jsonb_build_object('error', 'bad_backhand'); end if;
    v_clean := v_clean || jsonb_build_object('backhand', p_patch ->> 'backhand');
  end if;
  if p_patch ? 'yearsPlaying' then
    if p_patch ->> 'yearsPlaying' not in ('<1', '1-3', '3-5', '5+') then return jsonb_build_object('error', 'bad_years'); end if;
    v_clean := v_clean || jsonb_build_object('yearsPlaying', p_patch ->> 'yearsPlaying');
  end if;
  if p_patch ? 'goals' then
    v_clean := v_clean || jsonb_build_object('goals', left(btrim(coalesce(p_patch ->> 'goals', '')), 500));
  end if;
  if p_patch ? 'aiConsent' then
    if jsonb_typeof(p_patch -> 'aiConsent') <> 'boolean' then return jsonb_build_object('error', 'bad_consent'); end if;
    v_clean := v_clean || jsonb_build_object('aiConsent', p_patch -> 'aiConsent');
  end if;
  update public.docs set data = data || v_clean where path = 'academy/data/players/' || p_player;
  -- The account's own player is also the name coaches find (social-3.sql).
  if v_name is not null and p_player = v_uid::text then update public.profiles set display_name = v_name where user_id = v_uid; end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.family_remove_child(p_player text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid := public.my_family_id();
  v_name text;
begin
  if v_family is null or not public.is_family_admin() then return jsonb_build_object('error', 'not_admin'); end if;
  select coalesce(d.data ->> 'name', '') into v_name from public.docs d where d.path = 'academy/data/players/' || p_player;
  update public.family_children set removed_at = now(), removed_by = (select auth.uid())
    where family_id = v_family and player_id = p_player and removed_at is null;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  perform public.family_log(v_family, 'child_removed', null, p_player, v_name);
  return jsonb_build_object('ok', true);
end $$;

-- ---------- parents ----------

create or replace function public.family_new_invite() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid := public.ensure_family();
  v_code text;
  v_token text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  v_until timestamptz := now() + interval '7 days';
begin
  if v_family is null or not public.is_family_admin() then return jsonb_build_object('error', 'not_admin'); end if;
  -- The old code stops working.
  update public.family_invites set revoked_at = now() where family_id = v_family and used_at is null and revoked_at is null;
  v_code := public.new_family_code();
  insert into public.family_invites (code, token, family_id, created_by, expires_at) values (v_code, v_token, v_family, (select auth.uid()), v_until);
  return jsonb_build_object('ok', true, 'code', v_code, 'token', v_token, 'expiresAt', v_until);
end $$;

-- Joins the family of an active invite (code or link token). For an account that already has a profile.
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
    -- A family of one parent and no children (made at sign-up) is simply left; anything else is kept.
    if exists (select 1 from public.family_children fc where fc.family_id = v_mine and fc.removed_at is null)
       or exists (select 1 from public.family_parents fp where fp.family_id = v_mine and fp.removed_at is null and fp.user_id <> v_uid) then
      return jsonb_build_object('error', 'already_in_family');
    end if;
    update public.family_parents set removed_at = now(), removed_by = v_uid where family_id = v_mine and user_id = v_uid and removed_at is null;
  end if;
  insert into public.family_parents (family_id, user_id, role) values (v.family_id, v_uid, 'parent')
    on conflict (family_id, user_id) do update set role = 'parent', joined_at = now(), removed_at = null, removed_by = null;
  update public.family_invites set used_at = now(), used_by = v_uid where code = v.code;
  perform public.family_log(v.family_id, 'parent_joined', v_uid, null, public.parent_name(v_uid));
  return jsonb_build_object('ok', true, 'familyId', v.family_id);
end $$;

-- Sign-up from an invite: the parent's own profile (no player of their own), then the family.
create or replace function public.register_invited_parent(p_key text, p_first text, p_last text, p_consent text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_first text := btrim(regexp_replace(coalesce(p_first, ''), '\s+', ' ', 'g'));
  v_last text := btrim(regexp_replace(coalesce(p_last, ''), '\s+', ' ', 'g'));
  v public.family_invites;
begin
  if v_uid is null then return jsonb_build_object('error', 'not_signed_in'); end if;
  if exists (select 1 from public.profiles where user_id = v_uid) then return public.family_join(p_key); end if;
  if char_length(v_first) not between 1 and 40 or char_length(v_last) not between 1 and 40 then return jsonb_build_object('error', 'bad_name'); end if;
  if char_length(btrim(coalesce(p_consent, ''))) not between 1 and 40 then return jsonb_build_object('error', 'consent_required'); end if;
  v := public.active_invite(p_key);
  if v.code is null then return jsonb_build_object('error', 'invalid'); end if;
  insert into public.profiles (user_id, username, display_name, kind, first_name, last_name, holder, discoverable, guardian, consent_version, consent_at, details)
    values (v_uid, public.new_username(), v_first || ' ' || v_last, 'family', v_first, v_last, 'parent', false, true, btrim(p_consent), now(),
            jsonb_build_object('parentName', v_first || ' ' || v_last));
  -- Marks this account as having had a family, so ensure_family never makes it one of its own.
  return public.family_join(p_key);
end $$;

create or replace function public.family_remove_parent(p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid := public.my_family_id();
  v_name text := public.parent_name(p_user);
begin
  if v_family is null or not public.is_family_admin() then return jsonb_build_object('error', 'not_admin'); end if;
  if p_user = (select auth.uid()) then return jsonb_build_object('error', 'is_you'); end if;
  update public.family_parents set removed_at = now(), removed_by = (select auth.uid())
    where family_id = v_family and user_id = p_user and removed_at is null;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  perform public.family_log(v_family, 'parent_removed', p_user, null, v_name);
  return jsonb_build_object('ok', true);
end $$;

-- Any parent but the admin (who hands the role over first).
create or replace function public.family_leave() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_family uuid := public.my_family_id();
begin
  if v_family is null then return jsonb_build_object('error', 'not_family'); end if;
  if public.is_family_admin() then return jsonb_build_object('error', 'admin_must_hand_over'); end if;
  update public.family_parents set removed_at = now(), removed_by = v_uid where family_id = v_family and user_id = v_uid and removed_at is null;
  perform public.family_log(v_family, 'parent_left', v_uid, null, public.parent_name(v_uid));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.family_make_admin(p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_family uuid := public.my_family_id();
begin
  if v_family is null or not public.is_family_admin() then return jsonb_build_object('error', 'not_admin'); end if;
  if p_user = v_uid or not exists (select 1 from public.family_parents fp where fp.family_id = v_family and fp.user_id = p_user and fp.removed_at is null) then
    return jsonb_build_object('error', 'not_found');
  end if;
  update public.family_parents set role = 'parent' where family_id = v_family and user_id = v_uid;
  update public.family_parents set role = 'admin' where family_id = v_family and user_id = p_user;
  perform public.family_log(v_family, 'admin_changed', p_user, null, public.parent_name(p_user));
  return jsonb_build_object('ok', true);
end $$;

-- ---------- notifications ----------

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
    order by e.created_at desc
    limit 50;
end $$;

create or replace function public.family_mark_seen() returns jsonb
language sql security definer set search_path = '' as $$
  insert into public.family_seen (user_id, seen_at) values ((select auth.uid()), now())
    on conflict (user_id) do update set seen_at = excluded.seen_at;
  select jsonb_build_object('ok', true);
$$;

-- ---------- who may call what ----------

revoke all on function public.ensure_family(), public.new_family_code(), public.active_invite(text), public.family_log(uuid, text, uuid, text, text),
  public.parent_name(uuid) from public, anon, authenticated;
revoke all on function public.my_family_id(), public.is_family_admin(), public.is_family_of(text), public.my_family(), public.family_invite_info(text),
  public.family_add_child(text, text, int), public.family_update_child(text, jsonb), public.family_remove_child(text), public.family_new_invite(),
  public.family_join(text), public.register_invited_parent(text, text, text, text), public.family_remove_parent(uuid), public.family_leave(),
  public.family_make_admin(uuid), public.my_family_events(), public.family_mark_seen() from public, anon;
grant execute on function public.my_family_id(), public.is_family_admin(), public.is_family_of(text), public.my_family(),
  public.family_add_child(text, text, int), public.family_update_child(text, jsonb), public.family_remove_child(text), public.family_new_invite(),
  public.family_join(text), public.register_invited_parent(text, text, text, text), public.family_remove_parent(uuid), public.family_leave(),
  public.family_make_admin(uuid), public.my_family_events(), public.family_mark_seen() to authenticated;
-- The invite link's page is shown before signing in.
grant execute on function public.family_invite_info(text) to anon, authenticated;
