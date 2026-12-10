\set QUIET on
\set VERBOSITY terse
-- Runs after onboarding-test.sql, with supabase/test-results.sql applied on top. Accounts from
-- coaching-test.sql: coach Mert (1515…), family Aylin (1616…) with Deniz and Ela, adult player Can
-- (1717…) and another family (1919…).
insert into storage.buckets (id, name) values ('other', 'other') on conflict do nothing;
create or replace function public.qa_try_add(p_name text, p_bucket text = 'test-results') returns boolean language plpgsql as $$
begin
  insert into storage.objects (bucket_id, name) values (p_bucket, p_name);
  return true;
exception when insufficient_privilege then return false;
end $$;
grant execute on function public.qa_try_add(text, text) to authenticated, anon;

select public.qa('storage: the test-results space is private, 10 MB, PDFs and pictures only',
  (select not public and file_size_limit = 10485760 and 'application/pdf' = any (allowed_mime_types) and not 'text/html' = any (allowed_mime_types)
   from storage.buckets where id = 'test-results'));

set role authenticated;
select set_config('request.jwt.claims', '{"sub":"16161616-1616-1616-1616-161616161616"}', false) \g /dev/null
create temporary table t as select
  '16161616-1616-1616-1616-161616161616'::text as deniz,
  (select c ->> 'id' from jsonb_array_elements(public.my_family() -> 'children') c where c ->> 'name' = 'Ela Kaya') as ela;
grant select on t to authenticated, anon;
select public.update_player_details((select deniz from t), '{"healthConsent":false}'::jsonb) \g /dev/null
select public.qa('storage: no upload before the health consent', not public.qa_try_add((select deniz from t) || '/1-blood.pdf'));
select public.update_player_details((select deniz from t), '{"healthConsent":true}'::jsonb) \g /dev/null
select public.qa('storage: the family uploads a child''s test results once the consent is given', public.qa_try_add((select deniz from t) || '/1-blood.pdf'));
select public.qa('storage: …and sees them', (select count(*) from storage.objects where name = (select deniz from t) || '/1-blood.pdf') = 1);
select public.qa('storage: not into another space', not public.qa_try_add((select deniz from t) || '/2.pdf', 'other'));
select public.qa('storage: not outside a player''s folder', not public.qa_try_add('2-loose.pdf'));
select public.qa('storage: not into a player of another family', not public.qa_try_add('17171717-1717-1717-1717-171717171717/3.pdf'));
update storage.objects set name = name || 'x' where bucket_id = 'test-results';
select public.qa('storage: the family cannot change a file', (select count(*) from storage.objects where name = (select deniz from t) || '/1-blood.pdf') = 1);

select set_config('request.jwt.claims', '{"sub":"19191919-1919-1919-1919-191919191919"}', false) \g /dev/null
select public.qa('storage: another family sees nothing', (select count(*) from storage.objects where bucket_id = 'test-results') = 0);
select public.qa('storage: …and cannot upload for Deniz', not public.qa_try_add((select deniz from t) || '/4.pdf'));

-- Mert coaches Deniz (an active plan made here, as the earlier checks ended theirs).
reset role;
insert into public.coach_plans (coach_id, player_id, sessions)
select '15151515-1515-1515-1515-151515151515', '16161616-1616-1616-1616-161616161616', 4
where not exists (select 1 from public.coach_plans where coach_id = '15151515-1515-1515-1515-151515151515'
                  and player_id = '16161616-1616-1616-1616-161616161616' and ended_at is null);
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"15151515-1515-1515-1515-151515151515"}', false) \g /dev/null
select public.qa('storage: Deniz''s coach sees the file but cannot upload',
  (select count(*) from storage.objects where bucket_id = 'test-results') = 1
  and not public.qa_try_add((select deniz from t) || '/5.pdf'));

select set_config('request.jwt.claims', '{"sub":"17171717-1717-1717-1717-171717171717"}', false) \g /dev/null
select public.update_player_details('17171717-1717-1717-1717-171717171717', '{"healthConsent":true}'::jsonb) \g /dev/null
select public.qa('storage: an adult player uploads their own', public.qa_try_add('17171717-1717-1717-1717-171717171717/6.pdf'));
reset role;
set role anon;
select set_config('request.jwt.claims', '', false) \g /dev/null
select public.qa('storage: signed out, nothing is seen', (select count(*) from storage.objects where bucket_id = 'test-results') = 0);
reset role;
