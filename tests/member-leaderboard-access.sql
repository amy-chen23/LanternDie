-- Disposable PostgreSQL only. The schema and fixtures roll back.
\ir fixtures/report-schema.sql
\ir ../supabase/migrations/20261208000000_member_leaderboard.sql
-- Safe to apply again without breaking old clients.
\ir ../supabase/migrations/20261208000000_member_leaderboard.sql

update public.community_profiles set display_name='Same Name'
 where user_id in ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
delete from public.community_profiles where user_id='cccccccc-cccc-cccc-cccc-cccccccccccc';
insert into public.reports(id,user_id,photo_path) values
 ('33333333-3333-3333-3333-333333333333','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb/three.jpg'),
 ('44444444-4444-4444-4444-444444444444','cccccccc-cccc-cccc-cccc-cccccccccccc','cccccccc-cccc-cccc-cccc-cccccccccccc/four.jpg'),
 ('55555555-5555-5555-5555-555555555555','cccccccc-cccc-cccc-cccc-cccccccccccc','cccccccc-cccc-cccc-cccc-cccccccccccc/old.jpg'),
 ('66666666-6666-6666-6666-666666666666','cccccccc-cccc-cccc-cccc-cccccccccccc','cccccccc-cccc-cccc-cccc-cccccccccccc/zero.jpg');
update public.reports set workflow_status='published',published_at=now()
 where id <> '22222222-2222-2222-2222-222222222222';
update public.reports set published_at=least(date_trunc('week',now()),date_trunc('month',now())) - interval '1 day'
 where id='55555555-5555-5555-5555-555555555555';
insert into public.report_kill_credits(report_id,user_id,dead_insects) values
 ('11111111-1111-1111-1111-111111111111','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',4),
 ('22222222-2222-2222-2222-222222222222','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',99),
 ('33333333-3333-3333-3333-333333333333','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',4),
 ('44444444-4444-4444-4444-444444444444','cccccccc-cccc-cccc-cccc-cccccccccccc',2),
 ('55555555-5555-5555-5555-555555555555','cccccccc-cccc-cccc-cccc-cccccccccccc',100),
 ('66666666-6666-6666-6666-666666666666','cccccccc-cccc-cccc-cccc-cccccccccccc',0);

do $$begin
 assert not has_function_privilege('anon','public.get_member_leaderboard(text)','EXECUTE'), 'Anonymous rankings exposed';
 assert has_function_privilege('authenticated','public.get_member_leaderboard(text)','EXECUTE');
end$$;
set local role authenticated;
set local request.jwt.claim.sub='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
do $$declare period text; begin
 foreach period in array array['weekly','monthly'] loop
  assert (select array_agg(user_id) = array[
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid,
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::uuid,
    'cccccccc-cccc-cccc-cccc-cccccccccccc'::uuid
  ] from public.get_member_leaderboard(period)), 'Duplicate names lost their IDs or deterministic order';
  assert (select array_agg(verified_kills) = array[4,4,2]::bigint[] from public.get_member_leaderboard(period)), 'Ranking totals changed or unpublished/old credits leaked';
  assert (select count(*)=2 from public.get_member_leaderboard(period) where display_name='Same Name'), 'Duplicate names merged';
  assert (select display_name='Field member' from public.get_member_leaderboard(period) where user_id='cccccccc-cccc-cccc-cccc-cccccccccccc'), 'Missing name fallback changed';
  assert not exists (
    (select display_name,verified_kills from public.get_member_leaderboard(period)
     except all select * from public.get_raw_upload_leaderboard(period))
    union all
    (select * from public.get_raw_upload_leaderboard(period)
     except all select display_name,verified_kills from public.get_member_leaderboard(period))
  ), 'Legacy ranking behavior changed';
 end loop;
 assert public.must_fail($q$select * from public.get_member_leaderboard('daily')$q$), 'Invalid period accepted';
end$$;
set local request.jwt.claim.sub='';
do $$begin
 assert public.must_fail($q$select * from public.get_member_leaderboard('weekly')$q$), 'Missing authentication accepted';
end$$;
reset role;
rollback;
