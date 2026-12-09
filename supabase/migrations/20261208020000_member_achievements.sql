-- Permanent milestones are stored; current-leader badges are evaluated live.
create table public.member_badges (
  user_id uuid not null references auth.users(id) on delete cascade,
  badge_key text not null check (badge_key in ('first_report','kill_streak')),
  awarded_at timestamptz not null default now(),
  primary key(user_id,badge_key)
);
alter table public.member_badges enable row level security;
revoke all on public.member_badges from public,anon,authenticated,service_role;
grant select on public.member_badges to authenticated;
create policy "Read own badge awards" on public.member_badges for select to authenticated
  using (user_id=(select auth.uid()));

-- Remember the member's device timezone and personal best. No location is stored
-- here. Streaks are evaluated once a member's timezone has been supplied.
create table private.member_achievement_progress (
  user_id uuid primary key references auth.users(id) on delete cascade,
  time_zone text not null,
  best_streak integer not null default 0 check(best_streak>=0)
);
revoke all on private.member_achievement_progress from public,anon,authenticated,service_role;

create function private.refresh_member_achievements(p_user_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare first_date timestamptz; zone text; longest integer;
begin
  if not exists(select 1 from auth.users where id=p_user_id) then return; end if;
  select min(r.published_at) into first_date
    from public.reports r join public.report_kill_credits c on c.report_id=r.id
    where r.user_id=p_user_id and r.workflow_status='published' and c.dead_insects>0;
  if first_date is not null then
    insert into public.member_badges(user_id,badge_key,awarded_at)
      values(p_user_id,'first_report',first_date) on conflict do nothing;
  end if;
  select time_zone into zone from private.member_achievement_progress where user_id=p_user_id for update;
  if not found then return; end if;
  with days as (
    select distinct (r.created_at at time zone zone)::date as day
    from public.reports r join public.report_kill_credits c on c.report_id=r.id
    where r.user_id=p_user_id and r.workflow_status='published' and c.dead_insects>0
      and r.created_at<=now()
  ), islands as (
    select day-(row_number() over(order by day))::integer as run from days
  ), runs as (select count(*)::integer n from islands group by run)
  select coalesce(max(n),0) into longest from runs;
  update private.member_achievement_progress set best_streak=longest where user_id=p_user_id and best_streak<longest;
  if longest>=5 then
    insert into public.member_badges(user_id,badge_key) values(p_user_id,'kill_streak') on conflict do nothing;
  end if;
end; $$;
revoke all on function private.refresh_member_achievements(uuid) from public,anon,authenticated,service_role;

create function private.award_credit_achievements() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='DELETE' then perform private.refresh_member_achievements(old.user_id);
  else perform private.refresh_member_achievements(new.user_id); end if;
  return null;
end; $$;
revoke all on function private.award_credit_achievements() from public,anon,authenticated,service_role;
create trigger award_credit_achievements after insert or update or delete on public.report_kill_credits
  for each row execute function private.award_credit_achievements();

create function public.get_my_badge_progress(p_timezone text default 'UTC') returns jsonb
language plpgsql security definer set search_path='' as $$
declare member_id uuid:=auth.uid(); weekly boolean; monthly boolean; local_leader boolean:=false;
  pin_lat double precision; pin_lon double precision; has_pin boolean; best integer;
begin
  if member_id is null then raise exception 'Sign in required' using errcode='42501'; end if;
  if p_timezone is null or not exists(select 1 from pg_catalog.pg_timezone_names where name=p_timezone) then
    raise exception 'Valid timezone required' using errcode='22023';
  end if;
  insert into private.member_achievement_progress(user_id,time_zone) values(member_id,p_timezone)
    on conflict(user_id) do update set time_zone=excluded.time_zone
    where private.member_achievement_progress.time_zone is distinct from excluded.time_zone;
  perform private.refresh_member_achievements(member_id);
  select best_streak into best from private.member_achievement_progress where user_id=member_id;

  with totals as (
    select c.user_id,sum(c.dead_insects) n from public.report_kill_credits c join public.reports r on r.id=c.report_id
    where r.workflow_status='published' and r.published_at>=date_trunc('week',now()) group by c.user_id
  ) select exists(select 1 from totals where user_id=member_id and n>0 and n=(select max(n) from totals)) into weekly;
  with totals as (
    select c.user_id,sum(c.dead_insects) n from public.report_kill_credits c join public.reports r on r.id=c.report_id
    where r.workflow_status='published' and r.published_at>=date_trunc('month',now()) group by c.user_id
  ) select exists(select 1 from totals where user_id=member_id and n>0 and n=(select max(n) from totals)) into monthly;

  select m.latitude,m.longitude into pin_lat,pin_lon from public.report_map_locations m
    join public.reports r on r.id=m.report_id
    where r.user_id=member_id and r.visibility='public' and r.workflow_status<>'rejected'
    order by m.created_at desc,m.report_id desc limit 1;
  has_pin:=found;
  if has_pin then
    with totals as (
      select c.user_id,sum(c.dead_insects) n
      from public.report_map_locations m join public.reports r on r.id=m.report_id
      join public.report_kill_credits c on c.report_id=r.id
      where r.visibility='public' and r.workflow_status='published' and c.dead_insects>0
        and 2*3958.7613*asin(sqrt(least(1::double precision,greatest(0::double precision,
          power(sin(radians((m.latitude::double precision-pin_lat)/2)),2)
          +cos(radians(pin_lat))*cos(radians(m.latitude::double precision))
          *power(sin(radians((m.longitude::double precision-pin_lon)/2)),2)))))<=5
      group by c.user_id
    ) select exists(select 1 from totals where user_id=member_id and n>0 and n=(select max(n) from totals)) into local_leader;
  end if;
  return jsonb_build_object(
    'first_report',exists(select 1 from public.member_badges where user_id=member_id and badge_key='first_report'),
    'kill_streak',exists(select 1 from public.member_badges where user_id=member_id and badge_key='kill_streak'),
    'weekly_top_killer',weekly,'monthly_top_killer',monthly,
    'local_star',local_leader,'local_star_available',has_pin,'best_streak',best
  );
end; $$;
revoke all on function public.get_my_badge_progress(text) from public,anon,authenticated,service_role;
grant execute on function public.get_my_badge_progress(text) to authenticated;

-- First Report requires no timezone. Existing qualifying members receive it now;
-- historical streaks/bests are reconciled when their device timezone is known.
do $$declare member_id uuid; begin
  for member_id in select distinct user_id from public.report_kill_credits where dead_insects>0 loop
    perform private.refresh_member_achievements(member_id);
  end loop;
end; $$;
