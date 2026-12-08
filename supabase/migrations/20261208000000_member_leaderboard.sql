-- Keep the previous RPC available to older clients. Names are not unique;
-- profile navigation must use the ID of the member who earned each ranking.
create or replace function public.get_member_leaderboard(p_period text)
returns table(user_id uuid, display_name text, verified_kills bigint)
language plpgsql security definer set search_path = '' as $$
declare period_start timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_period = 'weekly' then period_start := date_trunc('week', now());
  elsif p_period = 'monthly' then period_start := date_trunc('month', now());
  else raise exception 'Period must be weekly or monthly' using errcode = '22023';
  end if;

  return query
    select c.user_id, coalesce(cp.display_name, 'Field member'), sum(c.dead_insects)::bigint
    from public.report_kill_credits c
    join public.reports r on r.id = c.report_id
    left join public.community_profiles cp on cp.user_id = c.user_id
    where r.workflow_status = 'published' and r.published_at >= period_start
    group by c.user_id, cp.display_name
    having sum(c.dead_insects) > 0
    order by sum(c.dead_insects) desc, coalesce(cp.display_name, 'Field member'), c.user_id;
end; $$;

revoke all on function public.get_member_leaderboard(text) from public, anon;
grant execute on function public.get_member_leaderboard(text) to authenticated;
