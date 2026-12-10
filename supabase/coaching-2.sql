-- Coaches part 2: the coach card also carries the languages a coach coaches in and whom they coach
-- (juniors, adults, pros), which coaches already choose at sign-up (onboarding.sql). The coach's
-- profile and invite page show them as "Languages" and "Coaching" (design rows CoachProfile and
-- CoachInviteLanding). Safe to run more than once; changes no data.
create or replace function public.coach_card(p_coach uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('username', p.username, 'name', p.display_name, 'verified', p.verified,
    'club', p.details ->> 'club', 'city', p.details ->> 'city', 'certifications', p.details ->> 'certifications',
    'bio', p.details ->> 'bio', 'yearsCoaching', p.details ->> 'yearsCoaching',
    'languages', p.details ->> 'languages', 'coaches', p.details ->> 'coaches')
  from public.profiles p where p.user_id = p_coach
$$;
revoke all on function public.coach_card(uuid) from public, anon, authenticated;
