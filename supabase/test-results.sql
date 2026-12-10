-- 21GRAM Tennis · test results a family or a player uploads (run after onboarding.sql).
-- Safe to run more than once. Nothing is deleted.
--
--  * A private storage bucket, "test-results": PDFs and pictures up to 10 MB.
--  * Each file sits in a folder named after its player: <player id>/<time>-<file name>.
--  * Uploading: the player's family (or an adult player for themself), and only once the player's
--    health consent is given: test results are health information.
--  * Seeing: whoever may see the player (their family, and their coach).
--  * Nobody can change or remove a file through the app yet.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('test-results', 'test-results', false, 10485760,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- The same people who may save a player's details (update_player_details), with the health consent given.
create or replace function public.can_add_test_result(p_player text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_player is not null and (select auth.uid()) is not null
    and (public.is_family_of(p_player)
         or (p_player = (select auth.uid())::text
             and exists (select 1 from public.profiles p where p.user_id = (select auth.uid()) and p.kind = 'family')))
    and exists (select 1 from public.docs d
                where d.path = 'academy/data/players/' || p_player and coalesce((d.data ->> 'healthConsent')::boolean, false))
$$;
revoke all on function public.can_add_test_result(text) from public, anon;
grant execute on function public.can_add_test_result(text) to authenticated;

drop policy if exists "test results: add" on storage.objects;
create policy "test results: add" on storage.objects for insert to authenticated
  with check (bucket_id = 'test-results' and public.can_add_test_result((storage.foldername(name))[1]));

drop policy if exists "test results: see" on storage.objects;
create policy "test results: see" on storage.objects for select to authenticated
  using (bucket_id = 'test-results' and public.can_see_player((storage.foldername(name))[1]));
