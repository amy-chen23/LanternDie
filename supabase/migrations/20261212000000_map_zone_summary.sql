create function public.get_map_zone_summary(
  p_latitude double precision,
  p_longitude double precision,
  p_radius_miles double precision
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  summary jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_latitude is null or p_latitude < -90 or p_latitude > 90
    or p_longitude is null or p_longitude < -180 or p_longitude > 180 then
    raise exception 'Map center is out of range' using errcode = '22023';
  end if;
  if p_radius_miles is null or p_radius_miles not in (1, 5, 10, 25) then
    raise exception 'Radius must be 1, 5, 10, or 25 miles' using errcode = '22023';
  end if;

  with active_area as materialized (
    select m.report_id, m.latitude, m.longitude, m.created_at, r.workflow_status
    from public.report_map_locations m
    join public.reports r on r.id = m.report_id
    where r.visibility = 'public'
      and r.workflow_status in ('pending_detection', 'pending_review', 'admin_review', 'published')
      and 2 * 3958.7613 * asin(sqrt(least(1::double precision, greatest(0::double precision,
        power(sin(radians((m.latitude::double precision - p_latitude) / 2)), 2)
        + cos(radians(p_latitude)) * cos(radians(m.latitude::double precision))
        * power(sin(radians((m.longitude::double precision - p_longitude) / 2)), 2)
      )))) <= p_radius_miles
  ),
  leader_totals as (
    select c.user_id, coalesce(cp.display_name, 'Field member') as display_name,
      sum(c.dead_insects)::bigint as verified_kills
    from active_area a
    join public.report_kill_credits c on c.report_id = a.report_id
    left join public.community_profiles cp on cp.user_id = c.user_id
    where a.workflow_status = 'published' and c.dead_insects > 0
    group by c.user_id, cp.display_name
  )
  select jsonb_build_object(
    'report_count', (select count(*) from active_area),
    'locations', coalesce((
      select jsonb_agg(jsonb_build_object('latitude', latitude, 'longitude', longitude)
        order by created_at desc, report_id desc)
      from active_area
    ), '[]'::jsonb),
    'leaders', coalesce((
      select jsonb_agg(jsonb_build_object('display_name', display_name, 'verified_kills', verified_kills)
        order by display_name, user_id)
      from leader_totals
      where verified_kills = (select max(verified_kills) from leader_totals)
    ), '[]'::jsonb)
  ) into summary;

  return summary;
end;
$$;

revoke all on function public.get_map_zone_summary(double precision, double precision, double precision)
  from public, anon, authenticated, service_role;
grant execute on function public.get_map_zone_summary(double precision, double precision, double precision)
  to authenticated;
