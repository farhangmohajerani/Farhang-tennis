-- 21GRAM Tennis · sign-up answers from the design's onboarding screens (run after coaching.sql).
-- Safe to run more than once. Nothing is deleted.
--
--  * A player's details beyond name, hand and backhand: date of birth, height, weight, ratings and
--    rankings, parents' height, tour, VO2 max (health information: only with the health consent).
--  * A coach's profile: languages, who they coach, a small photo, and the tips-by-email choice.
--  * "Connect to your child's profile": the family code is checked before the account exists.

-- ---------- a player's details ----------
-- Returns {"clean": {...}} with the keys that pass, or {"error": "..."} for the first that does not.
-- A key sent as null removes the answer.
create or replace function public.clean_player_extra(p jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  v jsonb := '{}'::jsonb;
  k text;
  n numeric;
  d date;
  -- key: [min, max, decimals]
  nums jsonb := '{"heightCm":[50,250,0],"weightKg":[10,250,1],"utr":[1,16.5,2],"itfJunior":[1,9999,0],"itfPro":[1,9999,0],
                  "te12":[1,9999,0],"te14":[1,9999,0],"te16":[1,9999,0],"motherCm":[100,230,0],"fatherCm":[100,230,0],
                  "tourSingles":[1,9999,0],"tourDoubles":[1,9999,0],"vo2max":[10,95,1]}';
begin
  if p is null or jsonb_typeof(p) <> 'object' then return jsonb_build_object('error', 'bad_patch'); end if;
  for k in select jsonb_object_keys(p) loop
    if jsonb_typeof(p -> k) = 'null' then
      if k = any (array['birthDate', 'tour', 'healthConsent']) or nums ? k then v := v || jsonb_build_object(k, null); end if;
      continue;
    end if;
    if nums ? k then
      if jsonb_typeof(p -> k) <> 'number' then return jsonb_build_object('error', 'bad_' || k); end if;
      n := (p ->> k)::numeric;
      if n < (nums -> k ->> 0)::numeric or n > (nums -> k ->> 1)::numeric then return jsonb_build_object('error', 'bad_' || k); end if;
      v := v || jsonb_build_object(k, round(n, (nums -> k ->> 2)::int));
    elsif k = 'birthDate' then
      if coalesce(p ->> k, '') !~ '^\d{4}-\d{2}-\d{2}$' then return jsonb_build_object('error', 'bad_birthDate'); end if;
      begin
        d := (p ->> k)::date;
      exception when others then
        return jsonb_build_object('error', 'bad_birthDate');
      end;
      if to_char(d, 'YYYY-MM-DD') <> p ->> k or d > (now() - interval '3 years')::date or d < (now() - interval '90 years')::date then
        return jsonb_build_object('error', 'bad_birthDate');
      end if;
      v := v || jsonb_build_object('birthDate', p ->> k, 'birthYear', extract(year from d)::int);
    elsif k = 'tour' then
      if p ->> k not in ('atp', 'wta') then return jsonb_build_object('error', 'bad_tour'); end if;
      v := v || jsonb_build_object(k, p ->> k);
    elsif k = 'healthConsent' then
      if jsonb_typeof(p -> k) <> 'boolean' then return jsonb_build_object('error', 'bad_healthConsent'); end if;
      v := v || jsonb_build_object(k, p -> k);
    end if;
  end loop;
  -- VO2 max is health information: kept only with the consent given in the same answer or before.
  if v ? 'vo2max' and jsonb_typeof(v -> 'vo2max') = 'number' and coalesce((v ->> 'healthConsent')::boolean, false) is not true then
    return jsonb_build_object('error', 'health_consent_required');
  end if;
  return jsonb_build_object('clean', v);
end $$;

-- An account's own player (an adult player, or a parent's first child), or any child of your family.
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
  -- The consent already given counts for a later VO2 max answer.
  r := public.clean_player_extra(case when p_patch ? 'vo2max' and not p_patch ? 'healthConsent' and v_old ? 'healthConsent'
                                      then p_patch || jsonb_build_object('healthConsent', v_old -> 'healthConsent') else p_patch end);
  if r ? 'error' then return r; end if;
  v_new := v_old || (r -> 'clean');
  -- Taking the health consent back removes the health information with it.
  if (r -> 'clean') ? 'healthConsent' and coalesce((r -> 'clean' ->> 'healthConsent')::boolean, false) is not true then
    v_new := v_new - 'vo2max';
  end if;
  update public.docs set data = v_new where path = 'academy/data/players/' || p_player;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- a coach's profile and the tips choice ----------
create or replace function public.clean_details(p_kind text, p_holder text, p_old jsonb, p_new jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  v jsonb := coalesce(p_old, '{}'::jsonb);
  k text;
  val text;
  allowed text[] := case
    when p_kind = 'coach' then array['club', 'city', 'yearsCoaching', 'certifications', 'bio', 'languages', 'coaches', 'photo', 'tips', 'phone']
    when p_holder = 'parent' then array['parentName', 'city', 'tips', 'phone', 'photo', 'familyActivity']
    else array['city', 'tips', 'phone', 'photo'] end;
  limits jsonb := '{"club":80,"city":60,"certifications":200,"bio":300,"parentName":80,"languages":200,"coaches":60}';
begin
  if p_new is null or jsonb_typeof(p_new) <> 'object' then return v; end if;
  for k in select jsonb_object_keys(p_new) loop
    continue when not (k = any (allowed));
    val := btrim(coalesce(p_new ->> k, ''));
    if val = '' then
      v := v - k;
    elsif k = 'yearsCoaching' then
      if val in ('0-2', '3-5', '6-10', '10+') then v := v || jsonb_build_object(k, val); end if;
    elsif k = 'tips' then
      if val = 'yes' then v := v || jsonb_build_object(k, val); else v := v - k; end if;
    elsif k = 'familyActivity' then
      -- Notifications about the family are on unless turned off.
      if val = 'off' then v := v || jsonb_build_object(k, val); else v := v - k; end if;
    elsif k = 'phone' then
      if val ~ '^\+?[0-9 ()-]{6,24}$' then v := v || jsonb_build_object(k, val); end if;
    elsif k = 'photo' then
      -- A small picture (the app makes it 256 pixels wide), never a link to somewhere else.
      if val ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$' and char_length(val) <= 120000 then
        v := v || jsonb_build_object(k, val);
      end if;
    else
      v := v || jsonb_build_object(k, left(val, (limits ->> k)::int));
    end if;
  end loop;
  return v;
end $$;

-- ---------- the family code, before the account exists ----------
create table if not exists public.family_code_lookups (
  at timestamptz not null default now(),
  ok boolean not null
);
alter table public.family_code_lookups enable row level security;
create index if not exists family_code_lookups_at on public.family_code_lookups (at);

-- Who invites and to which children, for the 6-character code: first names only, as anyone holding the
-- code can see them before signing up. Wrong codes are counted for everyone: after
-- 50 in 10 minutes nobody can try for a while, so the codes cannot be guessed one after the other.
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
    'children', coalesce((
      select jsonb_agg(split_part(btrim(coalesce(d.data ->> 'name', '')), ' ', 1) order by fc.added_at)
      from public.family_children fc left join public.docs d on d.path = 'academy/data/players/' || fc.player_id
      where fc.family_id = v.family_id and fc.removed_at is null), '[]'::jsonb),
    'expiresAt', v.expires_at);
end $$;

-- ---------- who may call what ----------
revoke all on function public.clean_player_extra(jsonb), public.clean_details(text, text, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.update_player_details(text, jsonb), public.family_code_info(text) from public, anon;
grant execute on function public.update_player_details(text, jsonb) to authenticated;
grant execute on function public.family_code_info(text) to anon, authenticated;
revoke all on public.family_code_lookups from public, anon, authenticated;
