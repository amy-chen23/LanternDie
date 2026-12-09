-- Disposable PostgreSQL only. Never run these fixtures against the linked project.
\ir fixtures/report-schema.sql
\ir ../supabase/migrations/20261111000000_report_processing_jobs.sql
\ir ../supabase/migrations/20261113183923_report_author_votes.sql
\ir ../supabase/migrations/20261119000000_identification_social_only.sql
\ir ../supabase/migrations/20261208000000_member_leaderboard.sql

insert into public.report_identifications(report_id,status,attempt_id,image_width,image_height,detections,updated_at) values
 ('11111111-1111-1111-1111-111111111111','detected',gen_random_uuid(),100,100,
 '[{"x":1,"y":1,"width":20,"height":20},{"x":30,"y":30,"width":20,"height":20},{"x":60,"y":60,"width":20,"height":20}]',now()),
 ('22222222-2222-2222-2222-222222222222','detected',gen_random_uuid(),100,100,'[{"x":1,"y":1,"width":20,"height":20}]',now());
select public.register_report_photo_hash('11111111-1111-1111-1111-111111111111',repeat('a',64));
select public.initialize_report_insects(report_id,updated_at) from public.report_identifications order by report_id;
-- Mixed historical labels must have no bearing on the new credit total.
update public.report_insects set label='alive',decision_source='community',decided_at=now(),reason='Historical label'
 where report_id='11111111-1111-1111-1111-111111111111' and (box->>'x')::int=1;
update public.report_insects set label='dead',decision_source='community',decided_at=now(),reason='Historical label'
 where report_id='11111111-1111-1111-1111-111111111111' and (box->>'x')::int=30;
insert into public.report_kill_credits(report_id,user_id,dead_insects)
 values('11111111-1111-1111-1111-111111111111','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',1);
create temp table original_insects as select * from public.report_insects;
create temp table original_votes as select * from public.report_votes;
create temp table original_reports as select id,published_at from public.reports;

\ir ../supabase/migrations/20261208010000_detection_box_kill_credits.sql

do $$begin
 assert (select dead_insects=3 from public.report_kill_credits where report_id='11111111-1111-1111-1111-111111111111'), 'Three boxes did not award three kills';
 assert not exists(select 1 from public.report_kill_credits where report_id='22222222-2222-2222-2222-222222222222'), 'Missing photo hash earned credit';
 assert not exists((select * from public.report_insects except select * from original_insects) union all (select * from original_insects except select * from public.report_insects)), 'Backfill changed boxes or life labels';
 assert not exists((select * from public.report_votes except select * from original_votes) union all (select * from original_votes except select * from public.report_votes)), 'Backfill changed social votes';
 assert not exists(select 1 from original_reports o join public.reports r using(id) where o.published_at is distinct from r.published_at), 'Backfill reset publication dates';
end$$;
create temp table original_credit as select * from public.report_kill_credits;
-- Re-running the migration must neither add duplicate kills nor update timestamps.
\ir ../supabase/migrations/20261208010000_detection_box_kill_credits.sql
do $$begin
 assert not exists((select * from public.report_kill_credits except select * from original_credit) union all (select * from original_credit except select * from public.report_kill_credits)), 'Recalculation was not idempotent';
end$$;

-- Late hash registration and box corrections update the same per-report total.
select public.register_report_photo_hash('22222222-2222-2222-2222-222222222222',repeat('b',64));
do $$begin assert (select dead_insects=1 from public.report_kill_credits where report_id='22222222-2222-2222-2222-222222222222'); end$$;
update public.report_insects set active=false where report_id='11111111-1111-1111-1111-111111111111' and (box->>'x')::int=1;
do $$begin assert (select dead_insects=2 from public.report_kill_credits where report_id='11111111-1111-1111-1111-111111111111'), 'Removing one box did not reduce kills'; end$$;
update public.report_insects set active=false where report_id='11111111-1111-1111-1111-111111111111';
do $$begin assert not exists(select 1 from public.report_kill_credits where report_id='11111111-1111-1111-1111-111111111111'), 'Zero boxes retained credit'; end$$;
update public.report_insects set active=true where report_id='11111111-1111-1111-1111-111111111111';
update public.reports set workflow_status='rejected' where id='11111111-1111-1111-1111-111111111111';
do $$begin assert not exists(select 1 from public.report_kill_credits where report_id='11111111-1111-1111-1111-111111111111'), 'Rejection retained credit'; end$$;
update public.reports set workflow_status='published' where id='11111111-1111-1111-1111-111111111111';
update public.report_identifications set status='failed' where report_id='22222222-2222-2222-2222-222222222222';
do $$begin assert not exists(select 1 from public.report_kill_credits where report_id='22222222-2222-2222-2222-222222222222'), 'Failed detection retained credit'; end$$;
update public.report_identifications set status='detected' where report_id='22222222-2222-2222-2222-222222222222';

set local role authenticated;
set local request.jwt.claim.sub='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
do $$begin
 assert (select verified_kills=4 from public.get_member_leaderboard('weekly')), 'Leaderboard does not sum box credits';
 assert (select verified_kills=4 from public.get_member_leaderboard('monthly')), 'Monthly leaderboard differs';
 assert public.must_fail($q$insert into public.report_kill_credits(report_id,user_id,dead_insects) values(gen_random_uuid(),auth.uid(),999)$q$), 'Client can forge kill credits';
 assert public.must_fail($q$select private.reconcile_report('11111111-1111-1111-1111-111111111111')$q$), 'Client can invoke private credit allocation';
 assert public.must_fail($q$update public.report_insects set active=false$q$), 'Client can forge boxes';
end$$;
reset role;

-- The existing detector worker must award credits in its normal completion path.
update public.report_processing_jobs set status='complete';
insert into public.reports(id,user_id,photo_path) values
 ('33333333-3333-3333-3333-333333333333','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/new.jpg');
set local role service_role;
do $$declare job record; begin
 select * into job from public.claim_report_processing_job();
 assert job.report_id='33333333-3333-3333-3333-333333333333';
 assert public.prepare_report_processing(job.report_id,job.lease_token,repeat('c',64));
 perform public.complete_report_processing(job.report_id,job.lease_token,
  '{"image_width":100,"image_height":100,"detections":[{"x":1,"y":1,"width":20,"height":20},{"x":30,"y":30,"width":20,"height":20},{"x":60,"y":60,"width":20,"height":20}]}','detector/1',0.5);
 assert (select dead_insects=3 from public.report_kill_credits where report_id=job.report_id), 'Worker did not award one kill per box';
 assert (select bool_and(label='pending') from public.report_insects where report_id=job.report_id), 'Worker invented alive/dead decisions';
end$$;
reset role;
insert into public.reports(id,user_id,photo_path) values
 ('44444444-4444-4444-4444-444444444444','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/duplicate.jpg');
set local role service_role;
do $$declare job record; begin
 select * into job from public.claim_report_processing_job();
 assert not public.prepare_report_processing(job.report_id,job.lease_token,repeat('c',64)), 'Duplicate accepted';
 assert not exists(select 1 from public.report_kill_credits where report_id=job.report_id), 'Duplicate earned kills';
end$$;
reset role;
rollback;
