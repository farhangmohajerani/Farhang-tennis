-- 21GRAM Tennis — coaches and players: a request with a session count, the coach's answer (accept,
-- suggest changes, decline), the agreement ("plan") with its session counter, more sessions, a goal,
-- and coach invite links. Run after family.sql. Only new tables and functions, plus a new body for
-- can_coach_player (same signature: the old connections still count, and so does an active plan).
-- Nothing is ever deleted: a request is answered, cancelled or runs out; a plan is ended.
-- Safe to run again.

-- An agreement between a coach and one player. sessions is null for a coach who joined by invite link.
create table if not exists public.coach_plans (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references auth.users (id) on delete cascade,
  player_id text not null,
  sessions int check (sessions is null or sessions between 1 and 200),
  minutes int check (minutes is null or minutes in (60, 90)),
  start_date date,
  goal jsonb,
  created_by uuid,
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  ended_by uuid
);
create unique index if not exists coach_plans_active on public.coach_plans (coach_id, player_id) where ended_at is null;
create index if not exists coach_plans_player_idx on public.coach_plans (player_id);

-- A request for a new plan (kind 'new') or for more sessions in a plan (kind 'more').
create table if not exists public.coach_requests (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('new', 'more')),
  coach_id uuid not null references auth.users (id) on delete cascade,
  player_id text not null,
  plan_id uuid references public.coach_plans (id),
  requested_by uuid not null,
  sessions int not null check (sessions between 1 and 50),
  minutes int not null check (minutes in (60, 90)),
  start_date date,
  note text check (char_length(note) <= 300),
  status text not null check (status in ('pending', 'countered', 'accepted', 'declined', 'cancelled')),
  counter jsonb,
  reply_note text check (char_length(reply_note) <= 300),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  responded_at timestamptz,
  responded_by uuid
);
-- One open request per coach and player.
create unique index if not exists coach_requests_open on public.coach_requests (coach_id, player_id) where status in ('pending', 'countered');
create index if not exists coach_requests_player_idx on public.coach_requests (player_id);

-- Sessions the coach logged in a plan. Held and "didn't come" use one; cancelled does not.
create table if not exists public.coach_sessions (
  id bigint generated always as identity primary key,
  plan_id uuid not null references public.coach_plans (id),
  on_date date not null,
  status text not null check (status in ('held', 'no_show', 'cancelled')),
  note text check (char_length(note) <= 200),
  logged_by uuid not null,
  created_at timestamptz not null default now()
);
create index if not exists coach_sessions_plan_idx on public.coach_sessions (plan_id, on_date);

-- A coach's invite link (shown as a QR code at the court): anyone may use it for 14 days.
create table if not exists public.coach_invites (
  token text primary key check (token ~ '^[0-9a-f]{64}$'),
  coach_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  revoked_at timestamptz
);
create index if not exists coach_invites_coach_idx on public.coach_invites (coach_id);

do $$
declare t text;
begin
  foreach t in array array['coach_plans', 'coach_requests', 'coach_sessions', 'coach_invites'] loop
    execute format('alter table public.%I enable row level security', t);
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'no_direct_access') then
      execute format('create policy no_direct_access on public.%I for all to authenticated using (false) with check (false)', t);
    end if;
  end loop;
end $$;

-- The family notifications also tell parents what a coach did (family.sql lists these kinds too).
alter table public.family_events drop constraint if exists family_events_kind_check;
alter table public.family_events add constraint family_events_kind_check check (kind in (
  'parent_joined', 'parent_removed', 'parent_left', 'child_added', 'child_removed', 'admin_changed',
  'coach_accepted', 'coach_countered', 'coach_declined', 'coach_ended', 'session_logged'));

-- ---------- helpers ----------

-- New body, same signature: a coach coaches a player through an accepted connection (as before), a
-- player they added themselves (as before), or an active plan.
create or replace function public.can_coach_player(p_player text) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and p_player is not null and not public.me_blocked() and (
    (public.is_account_id(p_player) and exists (
      select 1 from public.connections c
      where c.coach_id = (select auth.uid()) and c.family_id::text = p_player and c.status = 'accepted'))
    or (not public.is_account_id(p_player) and exists (
      select 1 from public.docs d
      where d.path = 'academy/data/players/' || p_player
        and d.data ->> 'ownerId' = (select auth.uid())::text
        and d.data -> 'archived' is distinct from 'true'::jsonb))
    or exists (select 1 from public.coach_plans cp where cp.coach_id = (select auth.uid()) and cp.player_id = p_player and cp.ended_at is null)
  )
$$;

-- Who decides for a player: a parent in the child's family, or an adult player for themselves.
create or replace function public.manages_player(p_player text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_player is not null and not public.me_blocked() and (
    public.is_family_of(p_player)
    or (p_player = (select auth.uid())::text and exists (
      select 1 from public.profiles p where p.user_id = (select auth.uid()) and p.kind = 'family' and p.holder = 'player')))
$$;

-- The players this person decides for (an older family account gets its family first).
create or replace function public.my_managed_players() returns table (id text, name text, birth_year int)
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  perform public.ensure_family();
  return query
    select d.data ->> 'id', d.data ->> 'name', nullif(d.data ->> 'birthYear', '')::int
    from public.docs d
    where d.path like 'academy/data/players/%'
      and (exists (select 1 from public.family_children fc join public.family_parents fp on fp.family_id = fc.family_id
                   where fc.player_id = d.data ->> 'id' and fc.removed_at is null and fp.user_id = v_uid and fp.removed_at is null)
           or (d.data ->> 'id' = v_uid::text and exists (select 1 from public.profiles p where p.user_id = v_uid and p.holder = 'player')))
    order by d.data ->> 'name';
end $$;

create or replace function public.player_name(p_player text) returns text
language sql stable security definer set search_path = '' as $$
  select d.data ->> 'name' from public.docs d where d.path = 'academy/data/players/' || p_player
$$;

-- Tell the child's family (if the player is in one) what the coach did.
create or replace function public.coach_log(p_player text, p_kind text) returns void
language sql security definer set search_path = '' as $$
  insert into public.family_events (family_id, kind, actor, subject_player, subject_name)
  select fc.family_id, p_kind, (select auth.uid()), p_player, public.player_name(p_player)
  from public.family_children fc where fc.player_id = p_player and fc.removed_at is null
$$;

create or replace function public.coach_card(p_coach uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('username', p.username, 'name', p.display_name, 'verified', p.verified,
    'club', p.details ->> 'club', 'city', p.details ->> 'city', 'certifications', p.details ->> 'certifications',
    'bio', p.details ->> 'bio', 'yearsCoaching', p.details ->> 'yearsCoaching')
  from public.profiles p where p.user_id = p_coach
$$;

-- A request as either side sees it; a request nobody answered in time reads "expired".
create or replace function public.coach_request_json(r public.coach_requests) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'kind', r.kind, 'coach', public.coach_card(r.coach_id), 'playerId', r.player_id,
    'playerName', public.player_name(r.player_id),
    'birthYear', (select nullif(d.data ->> 'birthYear', '')::int from public.docs d where d.path = 'academy/data/players/' || r.player_id),
    'planId', r.plan_id, 'sessions', r.sessions, 'minutes', r.minutes, 'startDate', r.start_date, 'note', r.note,
    'status', case when r.status in ('pending', 'countered') and r.expires_at <= now() then 'expired' else r.status end,
    'counter', r.counter, 'replyNote', r.reply_note, 'createdAt', r.created_at, 'expiresAt', r.expires_at, 'respondedAt', r.responded_at,
    'requestedByName', public.parent_name(r.requested_by), -- An adult player asking for themselves (a parent's first child also has the parent's id).
    'byPlayer', r.requested_by::text = r.player_id
      and exists (select 1 from public.profiles p where p.user_id = r.requested_by and p.holder = 'player'))
$$;

create or replace function public.coach_plan_json(c public.coach_plans) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'coach', public.coach_card(c.coach_id), 'playerId', c.player_id, 'playerName', public.player_name(c.player_id),
    'birthYear', (select nullif(d.data ->> 'birthYear', '')::int from public.docs d where d.path = 'academy/data/players/' || c.player_id),
    'sessions', c.sessions, 'minutes', c.minutes, 'startDate', c.start_date, 'goal', c.goal, 'createdAt', c.created_at, 'endedAt', c.ended_at,
    'used', (select count(*) from public.coach_sessions s where s.plan_id = c.id and s.status in ('held', 'no_show')),
    'history', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'date', s.on_date, 'status', s.status, 'note', s.note) order by s.on_date desc, s.id desc)
                         from public.coach_sessions s where s.plan_id = c.id), '[]'::jsonb),
    'openMore', (select public.coach_request_json(r) from public.coach_requests r
                 where r.plan_id = c.id and r.kind = 'more' and r.status in ('pending', 'countered') and r.expires_at > now() limit 1))
$$;

-- ---------- finding a coach ----------

create or replace function public.coach_search(p_query text)
returns table (username text, display_name text, verified boolean, club text, city text, certifications text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_q text := btrim(regexp_replace(public.norm_name(p_query), '[^[:alnum:]_. ''-]', '', 'g'));
  v_like text;
begin
  if (select auth.uid()) is null or public.my_kind() is distinct from 'family' or char_length(v_q) < 2 or public.me_blocked() then return; end if;
  v_like := replace(v_q, '_', '\_');
  return query
    select p.username, p.display_name, p.verified, p.details ->> 'club', p.details ->> 'city', p.details ->> 'certifications'
    from public.profiles p
    where p.kind = 'coach' and not p.blocked
      and (public.norm_name(p.first_name) like v_like || '%' or public.norm_name(p.last_name) like v_like || '%'
           or public.norm_name(p.display_name) like v_like || '%' or public.norm_name(p.display_name) like '% ' || v_like || '%'
           or public.norm_name(p.details ->> 'club') like '%' || v_like || '%'
           or public.norm_name(p.details ->> 'city') like v_like || '%')
    order by p.verified desc, public.norm_name(p.display_name), p.username
    limit 20;
end $$;

-- A coach's profile, and where each of my players stands with them.
create or replace function public.coach_profile(p_username text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_coach uuid;
begin
  if (select auth.uid()) is null or public.my_kind() is distinct from 'family' then return null; end if;
  select p.user_id into v_coach from public.profiles p where p.username = lower(btrim(coalesce(p_username, ''))) and p.kind = 'coach' and not p.blocked;
  if v_coach is null then return null; end if;
  return public.coach_card(v_coach) || jsonb_build_object('players', coalesce((
    select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name,
      'planId', (select c.id from public.coach_plans c where c.coach_id = v_coach and c.player_id = m.id and c.ended_at is null),
      'requestId', (select r.id from public.coach_requests r where r.coach_id = v_coach and r.player_id = m.id
                    and r.status in ('pending', 'countered') and r.expires_at > now())) order by m.name)
    from public.my_managed_players() m), '[]'::jsonb));
end $$;

-- ---------- requests ----------

create or replace function public.coaching_request(p_username text, p_players text[], p_sessions int, p_minutes int, p_start date, p_note text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_coach uuid;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_ids uuid[] := '{}';
  v_id uuid;
  p text;
begin
  if v_uid is null or public.my_kind() is distinct from 'family' then return jsonb_build_object('error', 'not_family'); end if;
  if public.me_blocked() then return jsonb_build_object('error', 'blocked'); end if;
  perform public.ensure_family();
  select pr.user_id into v_coach from public.profiles pr where pr.username = lower(btrim(coalesce(p_username, ''))) and pr.kind = 'coach' and not pr.blocked;
  if v_coach is null then return jsonb_build_object('error', 'not_found'); end if;
  if p_players is null or cardinality(p_players) = 0 or cardinality(p_players) > 10 then return jsonb_build_object('error', 'no_player'); end if;
  if p_sessions is null or p_sessions not between 1 and 50 then return jsonb_build_object('error', 'bad_sessions'); end if;
  if p_minutes is null or p_minutes not in (60, 90) then return jsonb_build_object('error', 'bad_minutes'); end if;
  if p_start is not null and (p_start < current_date - 1 or p_start > current_date + 365) then return jsonb_build_object('error', 'bad_date'); end if;
  if char_length(coalesce(v_note, '')) > 300 then return jsonb_build_object('error', 'too_long'); end if;
  if (select count(*) from public.coach_requests r where r.requested_by = v_uid and r.created_at > now() - interval '1 hour') >= 20 then
    return jsonb_build_object('error', 'too_many');
  end if;
  foreach p in array p_players loop
    if not public.manages_player(p) then return jsonb_build_object('error', 'not_family'); end if;
    if exists (select 1 from public.coach_plans c where c.coach_id = v_coach and c.player_id = p and c.ended_at is null) then
      return jsonb_build_object('error', 'already_coached');
    end if;
  end loop;
  foreach p in array p_players loop
    -- An open request nobody answered in time is closed first.
    update public.coach_requests set status = 'cancelled', responded_at = now()
      where coach_id = v_coach and player_id = p and status in ('pending', 'countered') and expires_at <= now();
    if exists (select 1 from public.coach_requests r where r.coach_id = v_coach and r.player_id = p and r.status in ('pending', 'countered')) then
      return jsonb_build_object('error', 'already_requested');
    end if;
    insert into public.coach_requests (kind, coach_id, player_id, requested_by, sessions, minutes, start_date, note, status)
      values ('new', v_coach, p, v_uid, p_sessions, p_minutes, p_start, v_note, 'pending') returning id into v_id;
    v_ids := v_ids || v_id;
  end loop;
  return jsonb_build_object('ok', true, 'ids', to_jsonb(v_ids));
end $$;

-- More sessions in a plan (the coach answers the same way).
create or replace function public.coaching_more(p_plan uuid, p_sessions int, p_minutes int, p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_plan public.coach_plans;
  v_id uuid;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select * into v_plan from public.coach_plans where id = p_plan and ended_at is null;
  if v_plan.id is null or not public.manages_player(v_plan.player_id) then return jsonb_build_object('error', 'not_found'); end if;
  if p_sessions is null or p_sessions not between 1 and 50 then return jsonb_build_object('error', 'bad_sessions'); end if;
  if p_minutes is null or p_minutes not in (60, 90) then return jsonb_build_object('error', 'bad_minutes'); end if;
  if char_length(coalesce(v_note, '')) > 300 then return jsonb_build_object('error', 'too_long'); end if;
  update public.coach_requests set status = 'cancelled', responded_at = now()
    where coach_id = v_plan.coach_id and player_id = v_plan.player_id and status in ('pending', 'countered') and expires_at <= now();
  if exists (select 1 from public.coach_requests r where r.coach_id = v_plan.coach_id and r.player_id = v_plan.player_id and r.status in ('pending', 'countered')) then
    return jsonb_build_object('error', 'already_requested');
  end if;
  insert into public.coach_requests (kind, coach_id, player_id, plan_id, requested_by, sessions, minutes, note, status)
    values ('more', v_plan.coach_id, v_plan.player_id, v_plan.id, (select auth.uid()), p_sessions, p_minutes, v_note, 'pending') returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

-- The family (or adult player) takes back a request that is still open.
create or replace function public.coaching_cancel(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_r public.coach_requests;
begin
  select * into v_r from public.coach_requests where id = p_id;
  if v_r.id is null or not public.manages_player(v_r.player_id) then return jsonb_build_object('error', 'not_found'); end if;
  if v_r.status not in ('pending', 'countered') then return jsonb_build_object('error', 'closed'); end if;
  update public.coach_requests set status = 'cancelled', responded_at = now(), responded_by = (select auth.uid()) where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- Make the agreement real (a new plan, or more sessions in the plan).
create or replace function public.coach_agree(p_r public.coach_requests, p_sessions int, p_minutes int, p_start date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_plan uuid;
begin
  if p_r.kind = 'more' then
    update public.coach_plans set sessions = coalesce(sessions, (select count(*) from public.coach_sessions s
                                    where s.plan_id = p_r.plan_id and s.status in ('held', 'no_show'))::int) + p_sessions,
                                  minutes = p_minutes
      where id = p_r.plan_id and ended_at is null returning id into v_plan;
  else
    insert into public.coach_plans (coach_id, player_id, sessions, minutes, start_date, created_by)
      values (p_r.coach_id, p_r.player_id, p_sessions, p_minutes, p_start, p_r.requested_by) returning id into v_plan;
  end if;
  return v_plan;
end $$;

-- An answer to an open request. The coach answers a new request: accept, counter (suggest changes) or
-- decline. The family answers the coach's suggestion: accept or decline.
create or replace function public.coaching_answer(p_id uuid, p_action text, p_sessions int default null, p_minutes int default null,
  p_start date default null, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_r public.coach_requests;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_plan uuid;
begin
  select * into v_r from public.coach_requests where id = p_id for update;
  if v_r.id is null then return jsonb_build_object('error', 'not_found'); end if;
  if public.me_blocked() then return jsonb_build_object('error', 'blocked'); end if;
  if char_length(coalesce(v_note, '')) > 300 then return jsonb_build_object('error', 'too_long'); end if;
  if v_r.status not in ('pending', 'countered') then return jsonb_build_object('error', 'closed'); end if;
  if v_r.expires_at <= now() then return jsonb_build_object('error', 'expired'); end if;

  if v_r.coach_id = v_uid and v_r.status = 'pending' then
    if p_action = 'accept' then
      if v_r.kind = 'new' and exists (select 1 from public.coach_plans c where c.coach_id = v_uid and c.player_id = v_r.player_id and c.ended_at is null) then
        return jsonb_build_object('error', 'already_coached');
      end if;
      v_plan := public.coach_agree(v_r, v_r.sessions, v_r.minutes, v_r.start_date);
      update public.coach_requests set status = 'accepted', responded_at = now(), responded_by = v_uid, reply_note = v_note, plan_id = v_plan where id = p_id;
      perform public.coach_log(v_r.player_id, 'coach_accepted');
      return jsonb_build_object('ok', true, 'planId', v_plan);
    elsif p_action = 'decline' then
      update public.coach_requests set status = 'declined', responded_at = now(), responded_by = v_uid, reply_note = v_note where id = p_id;
      perform public.coach_log(v_r.player_id, 'coach_declined');
      return jsonb_build_object('ok', true);
    elsif p_action = 'counter' then
      if p_sessions is null or p_sessions not between 1 and 50 then return jsonb_build_object('error', 'bad_sessions'); end if;
      if p_minutes is null or p_minutes not in (60, 90) then return jsonb_build_object('error', 'bad_minutes'); end if;
      if p_start is not null and (p_start < current_date - 1 or p_start > current_date + 365) then return jsonb_build_object('error', 'bad_date'); end if;
      if p_sessions = v_r.sessions and p_minutes = v_r.minutes and p_start is not distinct from v_r.start_date then
        return jsonb_build_object('error', 'no_change');
      end if;
      update public.coach_requests set status = 'countered', responded_at = now(), responded_by = v_uid,
        counter = jsonb_build_object('sessions', p_sessions, 'minutes', p_minutes, 'startDate', p_start, 'note', v_note),
        expires_at = now() + interval '14 days'
        where id = p_id;
      perform public.coach_log(v_r.player_id, 'coach_countered');
      return jsonb_build_object('ok', true);
    end if;
    return jsonb_build_object('error', 'bad_action');
  end if;

  if v_r.status = 'countered' and public.manages_player(v_r.player_id) then
    if p_action = 'accept' then
      if v_r.kind = 'new' and exists (select 1 from public.coach_plans c where c.coach_id = v_r.coach_id and c.player_id = v_r.player_id and c.ended_at is null) then
        return jsonb_build_object('error', 'already_coached');
      end if;
      v_plan := public.coach_agree(v_r, (v_r.counter ->> 'sessions')::int, (v_r.counter ->> 'minutes')::int, nullif(v_r.counter ->> 'startDate', '')::date);
      update public.coach_requests set status = 'accepted', responded_at = now(), responded_by = v_uid, plan_id = v_plan where id = p_id;
      return jsonb_build_object('ok', true, 'planId', v_plan);
    elsif p_action = 'decline' then
      update public.coach_requests set status = 'declined', responded_at = now(), responded_by = v_uid where id = p_id;
      return jsonb_build_object('ok', true);
    end if;
    return jsonb_build_object('error', 'bad_action');
  end if;
  return jsonb_build_object('error', 'not_found');
end $$;

-- ---------- the plan ----------

create or replace function public.coaching_log_session(p_plan uuid, p_date date, p_status text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_plan public.coach_plans;
  v_used int;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select * into v_plan from public.coach_plans where id = p_plan and ended_at is null for update;
  if v_plan.id is null or v_plan.coach_id is distinct from (select auth.uid()) or public.me_blocked() then return jsonb_build_object('error', 'not_found'); end if;
  if p_status is null or p_status not in ('held', 'no_show', 'cancelled') then return jsonb_build_object('error', 'bad_status'); end if;
  if p_date is null or p_date > current_date + 1 or p_date < current_date - 60 then return jsonb_build_object('error', 'bad_date'); end if;
  if char_length(coalesce(v_note, '')) > 200 then return jsonb_build_object('error', 'too_long'); end if;
  select count(*) into v_used from public.coach_sessions s where s.plan_id = p_plan and s.status in ('held', 'no_show');
  if p_status <> 'cancelled' and v_plan.sessions is not null and v_used >= v_plan.sessions then return jsonb_build_object('error', 'no_sessions_left'); end if;
  insert into public.coach_sessions (plan_id, on_date, status, note, logged_by) values (p_plan, p_date, p_status, v_note, (select auth.uid()));
  perform public.coach_log(v_plan.player_id, 'session_logged');
  return jsonb_build_object('ok', true, 'used', v_used + case when p_status = 'cancelled' then 0 else 1 end);
end $$;

-- What the player should work on in this plan (the coach sees it).
create or replace function public.coaching_set_goal(p_plan uuid, p_areas text[], p_target text default null, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_plan public.coach_plans;
  v_areas text[] := coalesce(p_areas, '{}');
  v_target text := nullif(btrim(coalesce(p_target, '')), '');
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select * into v_plan from public.coach_plans where id = p_plan and ended_at is null;
  if v_plan.id is null or not public.manages_player(v_plan.player_id) then return jsonb_build_object('error', 'not_found'); end if;
  if cardinality(v_areas) > 3 or exists (select 1 from unnest(v_areas) a where a not in
       ('serve', 'forehand', 'backhand', 'return', 'volley', 'footwork', 'fitness', 'matchplay', 'confidence'))
     or cardinality(v_areas) <> (select count(distinct a) from unnest(v_areas) a) then
    return jsonb_build_object('error', 'bad_areas');
  end if;
  if char_length(coalesce(v_target, '')) > 80 or char_length(coalesce(v_note, '')) > 300 then return jsonb_build_object('error', 'too_long'); end if;
  if cardinality(v_areas) = 0 and v_target is null and v_note is null then return jsonb_build_object('error', 'empty'); end if;
  update public.coach_plans set goal = jsonb_build_object('areas', to_jsonb(v_areas), 'target', v_target, 'note', v_note,
    'setBy', public.parent_name((select auth.uid())), 'setAt', now()) where id = p_plan;
  return jsonb_build_object('ok', true);
end $$;

-- The family or the coach ends the plan: the coach stops seeing the player; history stays.
create or replace function public.coaching_end(p_plan uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_plan public.coach_plans;
begin
  select * into v_plan from public.coach_plans where id = p_plan and ended_at is null;
  if v_plan.id is null or not (v_plan.coach_id = (select auth.uid()) or public.manages_player(v_plan.player_id)) then
    return jsonb_build_object('error', 'not_found');
  end if;
  update public.coach_plans set ended_at = now(), ended_by = (select auth.uid()) where id = p_plan;
  -- An open "more sessions" request for this plan closes with it.
  update public.coach_requests set status = 'cancelled', responded_at = now(), responded_by = (select auth.uid())
    where plan_id = p_plan and status in ('pending', 'countered');
  if v_plan.coach_id = (select auth.uid()) then perform public.coach_log(v_plan.player_id, 'coach_ended'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- Everything on one page: for a family or player, their players' requests and plans; for a coach,
-- the requests to them, their players and their invite link. Closed requests stay 30 days.
create or replace function public.coaching_overview() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_kind text := public.my_kind();
begin
  if v_uid is null or v_kind is null then return null; end if;
  if v_kind = 'coach' then
    return jsonb_build_object('side', 'coach',
      'requests', coalesce((select jsonb_agg(public.coach_request_json(r) order by r.created_at desc) from public.coach_requests r
        where r.coach_id = v_uid and (r.status in ('pending', 'countered') or r.responded_at > now() - interval '30 days')), '[]'::jsonb),
      'plans', coalesce((select jsonb_agg(public.coach_plan_json(c) order by public.player_name(c.player_id)) from public.coach_plans c
        where c.coach_id = v_uid and c.ended_at is null), '[]'::jsonb),
      'invite', (select jsonb_build_object('token', i.token, 'expiresAt', i.expires_at) from public.coach_invites i
        where i.coach_id = v_uid and i.revoked_at is null and i.expires_at > now() order by i.created_at desc limit 1));
  end if;
  return jsonb_build_object('side', 'family',
    'players', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'birthYear', m.birth_year)) from public.my_managed_players() m), '[]'::jsonb),
    'requests', coalesce((select jsonb_agg(public.coach_request_json(r) order by r.created_at desc) from public.coach_requests r
      where public.manages_player(r.player_id) and r.kind = 'new'
        and (r.status in ('pending', 'countered') or r.responded_at > now() - interval '30 days')), '[]'::jsonb),
    'plans', coalesce((select jsonb_agg(public.coach_plan_json(c) order by c.created_at) from public.coach_plans c
      where public.manages_player(c.player_id) and c.ended_at is null), '[]'::jsonb));
end $$;

-- ---------- coach invite links ----------

create or replace function public.coach_new_invite() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  -- 2 × 122 random bits from gen_random_uuid() (built in, no extension needed).
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if v_uid is null or public.my_kind() is distinct from 'coach' or public.me_blocked() then return jsonb_build_object('error', 'not_coach'); end if;
  update public.coach_invites set revoked_at = now() where coach_id = v_uid and revoked_at is null;
  insert into public.coach_invites (token, coach_id) values (v_token, v_uid);
  return jsonb_build_object('ok', true, 'token', v_token, 'expiresAt', now() + interval '14 days');
end $$;

-- The invite page, shown before signing in: the coach's public profile only.
create or replace function public.coach_invite_info(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_i public.coach_invites;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return jsonb_build_object('error', 'invalid'); end if;
  select * into v_i from public.coach_invites where token = p_token;
  if v_i.token is null or exists (select 1 from public.profiles p where p.user_id = v_i.coach_id and p.blocked) then return jsonb_build_object('error', 'invalid'); end if;
  if v_i.revoked_at is not null or v_i.expires_at <= now() then return jsonb_build_object('error', 'expired'); end if;
  return jsonb_build_object('ok', true, 'coach', public.coach_card(v_i.coach_id) - 'username');
end $$;

-- A parent accepts for the children they choose (an adult player for themselves): the coach is
-- their coach at once, without a session count.
create or replace function public.coach_invite_accept(p_token text, p_players text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_i public.coach_invites;
  p text;
  n int := 0;
begin
  if (select auth.uid()) is null or public.my_kind() is distinct from 'family' then return jsonb_build_object('error', 'not_family'); end if;
  perform public.ensure_family();
  select * into v_i from public.coach_invites where token = coalesce(p_token, '');
  if v_i.token is null or v_i.revoked_at is not null or v_i.expires_at <= now() then return jsonb_build_object('error', 'invalid'); end if;
  if p_players is null or cardinality(p_players) = 0 or cardinality(p_players) > 10 then return jsonb_build_object('error', 'no_player'); end if;
  foreach p in array p_players loop
    if not public.manages_player(p) then return jsonb_build_object('error', 'not_family'); end if;
  end loop;
  foreach p in array p_players loop
    if not exists (select 1 from public.coach_plans c where c.coach_id = v_i.coach_id and c.player_id = p and c.ended_at is null) then
      insert into public.coach_plans (coach_id, player_id, created_by) values (v_i.coach_id, p, (select auth.uid()));
      -- A request still open to this coach is answered by the invite.
      update public.coach_requests set status = 'cancelled', responded_at = now(), responded_by = (select auth.uid())
        where coach_id = v_i.coach_id and player_id = p and status in ('pending', 'countered');
      n := n + 1;
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'added', n, 'coach', public.coach_card(v_i.coach_id) ->> 'name');
end $$;

-- ---------- who may call what ----------

revoke all on function public.manages_player(text), public.my_managed_players(), public.player_name(text), public.coach_log(text, text),
  public.coach_card(uuid), public.coach_request_json(public.coach_requests), public.coach_plan_json(public.coach_plans),
  public.coach_agree(public.coach_requests, int, int, date) from public, anon, authenticated;
revoke all on function public.coach_search(text), public.coach_profile(text), public.coaching_request(text, text[], int, int, date, text),
  public.coaching_more(uuid, int, int, text), public.coaching_cancel(uuid), public.coaching_answer(uuid, text, int, int, date, text),
  public.coaching_log_session(uuid, date, text, text), public.coaching_set_goal(uuid, text[], text, text), public.coaching_end(uuid),
  public.coaching_overview(), public.coach_new_invite(), public.coach_invite_info(text), public.coach_invite_accept(text, text[]) from public, anon;
grant execute on function public.coach_search(text), public.coach_profile(text), public.coaching_request(text, text[], int, int, date, text),
  public.coaching_more(uuid, int, int, text), public.coaching_cancel(uuid), public.coaching_answer(uuid, text, int, int, date, text),
  public.coaching_log_session(uuid, date, text, text), public.coaching_set_goal(uuid, text[], text, text), public.coaching_end(uuid),
  public.coaching_overview(), public.coach_new_invite(), public.coach_invite_accept(text, text[]) to authenticated;
-- The invite link's page is shown before signing in.
grant execute on function public.coach_invite_info(text) to anon, authenticated;
