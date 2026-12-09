-- Disposable PostgreSQL only. All fixtures and privileges roll back.
\ir fixtures/report-schema.sql
\ir ../supabase/migrations/20261111000000_report_processing_jobs.sql
\ir ../supabase/migrations/20261113183923_report_author_votes.sql
\ir ../supabase/migrations/20261119000000_identification_social_only.sql
\ir ../supabase/migrations/20261208000000_member_leaderboard.sql
\ir ../supabase/migrations/20261208010000_detection_box_kill_credits.sql
\ir ../supabase/migrations/20261122000000_private_report_location_metadata.sql
\ir ../supabase/migrations/20261123000000_approximate_report_map_locations.sql

create function public.test_sighting(member uuid, uploaded timestamptz, boxes integer, lat numeric default null, lon numeric default null)
returns uuid language plpgsql as $$
declare rid uuid:=gen_random_uuid(); detection_time timestamptz; detections jsonb;
begin
 insert into public.reports(id,user_id,photo_path,created_at,observed_on,visibility)
 values(rid,member,member::text||'/'||rid::text||'.jpg',uploaded,uploaded::date,'public');
 select jsonb_agg(jsonb_build_object('x',(i-1)*12,'y',1,'width',10,'height',10)) into detections from generate_series(1,boxes) i;
 insert into public.report_identifications(report_id,status,attempt_id,image_width,image_height,detections,updated_at)
 values(rid,'detected',gen_random_uuid(),2000,100,coalesce(detections,'[]'),now()) returning updated_at into detection_time;
 perform public.register_report_photo_hash(rid,repeat(md5(rid::text),2));
 perform public.initialize_report_insects(rid,detection_time);
 update public.reports set published_at=uploaded where id=rid;
 if lat is not null then insert into public.report_map_locations(report_id,latitude,longitude,created_at) values(rid,lat,lon,now()-interval '1 day'); end if;
 return rid;
end; $$;
-- A has a seven-day historical run, B has four recent days and seven kills,
-- C has seven kills far from B. Multiple boxes/photos never inflate streak days.
select public.test_sighting('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',date_trunc('day',now())-interval '60 days'+i*interval '1 day',1) from generate_series(0,6) i;
select public.test_sighting('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',date_trunc('day',now())-i*interval '1 day',1,0,0) from generate_series(0,3) i;
select public.test_sighting('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',date_trunc('day',now()),3,0,0);
select public.test_sighting('cccccccc-cccc-cccc-cccc-cccccccccccc',now(),7,50,50);
update public.reports set published_at=now() where user_id in ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','cccccccc-cccc-cccc-cccc-cccccccccccc') and workflow_status='published';
insert into auth.users(id) values('dddddddd-dddd-dddd-dddd-dddddddddddd'),('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee');
create temp table score_before as select * from public.report_kill_credits;
\ir ../supabase/migrations/20261208020000_member_achievements.sql

do $$begin
 assert (select count(*)=3 from public.member_badges where badge_key='first_report'), 'First Report backfill missing qualifying members';
 assert not exists(select 1 from public.member_badges where badge_key='kill_streak'), 'Unknown timezone caused premature streak award';
 assert not exists((select * from public.report_kill_credits except select * from score_before) union all (select * from score_before except select * from public.report_kill_credits)), 'Badge rollout changed scoring';
 assert not has_function_privilege('anon','public.get_my_badge_progress(text)','EXECUTE');
 assert not has_table_privilege('authenticated','public.member_badges','INSERT');
end$$;
set local role authenticated;
set local request.jwt.claim.sub='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
do $$declare progress jsonb; begin
 progress:=public.get_my_badge_progress('UTC');
 assert (progress->>'first_report')::boolean and (progress->>'kill_streak')::boolean;
 assert (progress->>'best_streak')::integer=7, 'Historical best streak not calculated';
 assert not (progress->>'local_star_available')::boolean, 'No-pin member given a local area';
 assert not (progress->>'weekly_top_killer')::boolean, 'Historical kills won current week';
 assert (select count(*)=2 from public.member_badges), 'Another member award leaked through RLS';
 assert public.must_fail($q$insert into public.member_badges(user_id,badge_key) values(auth.uid(),'first_report')$q$), 'Member can forge badge';
 assert public.must_fail($q$update public.member_badges set awarded_at=now()$q$), 'Member can change badge';
 assert public.must_fail($q$select * from private.member_achievement_progress$q$), 'Private progress exposed';
 assert public.must_fail($q$select public.get_my_badge_progress('invalid/timezone')$q$), 'Invalid timezone accepted';
end$$;
set local request.jwt.claim.sub='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
do $$declare progress jsonb; begin
 progress:=public.get_my_badge_progress('UTC');
 assert (progress->>'weekly_top_killer')::boolean and (progress->>'monthly_top_killer')::boolean, 'Tied leader did not receive current badges';
 assert (progress->>'local_star')::boolean, 'Nearby leader lost against distant kills';
 assert (progress->>'best_streak')::integer=4 and not (progress->>'kill_streak')::boolean, 'Four days earned five-day badge';
end$$;
set local request.jwt.claim.sub='cccccccc-cccc-cccc-cccc-cccccccccccc';
do $$declare progress jsonb; begin
 progress:=public.get_my_badge_progress('UTC');
 assert (progress->>'weekly_top_killer')::boolean and (progress->>'monthly_top_killer')::boolean, 'Second tied leader omitted';
end$$;
reset role;
-- Current leader awards move when scores change. Distant reports stay outside
-- the five-mile local calculation; shared nearby sightings compete locally.
select public.test_sighting('cccccccc-cccc-cccc-cccc-cccccccccccc',now(),3,50,50);
select public.test_sighting('cccccccc-cccc-cccc-cccc-cccccccccccc',now(),100,0,0.10);
set local role authenticated;
set local request.jwt.claim.sub='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
do $$declare progress jsonb; begin
 progress:=public.get_my_badge_progress('UTC');
 assert not (progress->>'weekly_top_killer')::boolean and not (progress->>'monthly_top_killer')::boolean, 'Former global leader kept current badges';
 assert (progress->>'local_star')::boolean, 'Over-five-mile sightings changed Local Star';
end$$;
reset role;
select public.test_sighting('cccccccc-cccc-cccc-cccc-cccccccccccc',now(),8,0,0.01);
set local role authenticated;
set local request.jwt.claim.sub='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
do $$begin assert not (public.get_my_badge_progress('UTC')->>'local_star')::boolean, 'Higher nearby score did not change Local Star'; end$$;
reset role;
-- The fifth distinct day awards immediately through the trusted credit trigger.
select public.test_sighting('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',date_trunc('day',now())-interval '4 days',1);
do $$begin
 assert exists(select 1 from public.member_badges where user_id='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' and badge_key='kill_streak'), 'Fifth day failed to issue badge';
 assert (select best_streak=5 from private.member_achievement_progress where user_id='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
end$$;
-- A new shared pin moves the member's local area. No GPS permission is requested.
select public.test_sighting('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',now(),1,50,50) as latest_pin \gset
update public.report_map_locations set created_at=now() where report_id=:'latest_pin';
set local role authenticated;
do $$declare progress jsonb; begin
 progress:=public.get_my_badge_progress('UTC');
 assert not (progress->>'local_star')::boolean, 'Latest map pin did not move the local area';
end$$;
set local request.jwt.claim.sub='dddddddd-dddd-dddd-dddd-dddddddddddd';
do $$declare progress jsonb; begin
 progress:=public.get_my_badge_progress('UTC');
 assert not (progress->>'first_report')::boolean and not (progress->>'kill_streak')::boolean;
 assert not (progress->>'weekly_top_killer')::boolean and not (progress->>'monthly_top_killer')::boolean;
 assert (progress->>'best_streak')::integer=0;
end$$;
reset role;
-- Five UTC dates collapse to four local dates: no default-timezone false award.
select public.test_sighting('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',(date_trunc('day',now() at time zone 'UTC') at time zone 'UTC')-interval '10 days'+i*interval '1 day'+case when i=0 then interval '23 hours' else interval '1 hour' end,1) from generate_series(0,4) i;
set local role authenticated;
set local request.jwt.claim.sub='eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
do $$declare progress jsonb; begin
 progress:=public.get_my_badge_progress('America/New_York');
 assert (progress->>'best_streak')::integer=4 and not (progress->>'kill_streak')::boolean, 'Streak ignored local calendar dates';
end$$;
reset role;
-- Milestones and personal bests survive removal of old posts; retries are unique.
delete from public.reports where user_id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
set local role authenticated;
set local request.jwt.claim.sub='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
do $$declare progress jsonb; begin
 progress:=public.get_my_badge_progress('UTC');
 perform public.get_my_badge_progress('UTC');
 assert (progress->>'best_streak')::integer=7 and (progress->>'kill_streak')::boolean and (progress->>'first_report')::boolean;
 assert (select count(*)=2 from public.member_badges), 'Retry duplicated awards';
end$$;
set local request.jwt.claim.sub='';
do $$begin assert public.must_fail($q$select public.get_my_badge_progress('UTC')$q$), 'Anonymous caller accessed awards'; end$$;
reset role;
-- A fresh worker result issues First Report without opening the profile.
update public.report_processing_jobs set status='complete';
insert into public.reports(id,user_id,photo_path) values
 ('99999999-9999-9999-9999-999999999999','dddddddd-dddd-dddd-dddd-dddddddddddd','dddddddd-dddd-dddd-dddd-dddddddddddd/worker.jpg');
set local role service_role;
do $$declare job record; begin
 select * into job from public.claim_report_processing_job();
 assert job.report_id='99999999-9999-9999-9999-999999999999';
 assert public.prepare_report_processing(job.report_id,job.lease_token,repeat('f',64));
 perform public.complete_report_processing(job.report_id,job.lease_token,
  '{"image_width":100,"image_height":100,"detections":[{"x":1,"y":1,"width":20,"height":20}]}','detector/1',0.5);
end$$;
reset role;
do $$begin assert exists(select 1 from public.member_badges where user_id='dddddddd-dddd-dddd-dddd-dddddddddddd' and badge_key='first_report'), 'Worker failed to issue First Report'; end$$;
delete from auth.users where id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
do $$begin assert not exists(select 1 from public.member_badges where user_id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'), 'Deleted account retained badges'; end$$;
rollback;
