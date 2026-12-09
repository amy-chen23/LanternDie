-- One active, server-initialized lanternfly box = one verified kill.
-- The legacy dead_insects column remains the credit total for compatibility;
-- alive/dead labels, classifier scores and social votes do not affect this total.
create or replace function private.reconcile_report(p_report_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.reports; box_count integer;
begin
  select * into r from public.reports where id = p_report_id for update;
  if not found then return; end if;
  if r.workflow_status = 'rejected' then
    delete from public.report_kill_credits where report_id = r.id;
    return;
  end if;

  select count(*)::integer into box_count
    from public.report_insects where report_id = r.id and active;
  if r.insects_ready and box_count > 0
    and exists(select 1 from public.report_photo_hashes where report_id = r.id)
    and exists(select 1 from public.report_identifications where report_id = r.id and status = 'detected') then
    -- Preserve the original publication date when recalculating existing posts.
    if r.workflow_status <> 'published' or r.published_at is null or r.review_started_at is not null then
      update public.reports set workflow_status = 'published',
        published_at = coalesce(published_at, now()), review_started_at = null where id = r.id;
    end if;
    insert into public.report_kill_credits(report_id, user_id, dead_insects)
      values(r.id, r.user_id, box_count)
      on conflict(report_id) do update set user_id = excluded.user_id,
        dead_insects = excluded.dead_insects, updated_at = now()
      where public.report_kill_credits.dead_insects is distinct from excluded.dead_insects
         or public.report_kill_credits.user_id is distinct from excluded.user_id;
  else
    -- An incomplete/failed check, a duplicate without a hash, or zero boxes
    -- cannot retain stale credit. Existing published posts stay visible.
    delete from public.report_kill_credits where report_id = r.id;
    if r.published_at is null then
      update public.reports set workflow_status = case
        when exists(select 1 from public.report_identifications where report_id = r.id and status = 'not_detected')
          then 'rejected' else 'pending_detection' end,
        review_started_at = null
        where id = r.id and (workflow_status <> case
          when exists(select 1 from public.report_identifications where report_id = r.id and status = 'not_detected')
            then 'rejected' else 'pending_detection' end or review_started_at is not null);
    end if;
  end if;
end; $$;
revoke all on function private.reconcile_report(uuid) from public, anon, authenticated, service_role;

-- Existing box and hash triggers already call reconcile_report. Also cover
-- rejection/readiness changes and invalidated detector results.
create or replace function private.reconcile_report_credit_state() returns trigger
language plpgsql security definer set search_path = '' as $$
begin perform private.reconcile_report(new.id); return null; end; $$;
revoke all on function private.reconcile_report_credit_state() from public, anon, authenticated, service_role;
drop trigger if exists reconcile_report_credit_state on public.reports;
create trigger reconcile_report_credit_state after update of workflow_status, insects_ready on public.reports
  for each row when (old.workflow_status is distinct from new.workflow_status or old.insects_ready is distinct from new.insects_ready)
  execute function private.reconcile_report_credit_state();
drop trigger if exists reconcile_detection_credits on public.report_identifications;
create trigger reconcile_detection_credits after insert or update or delete on public.report_identifications
  for each row execute function private.insect_changed();

-- Recalculate existing eligible detections under the same rule, without changing
-- boxes, labels, votes, photo hashes, or existing publication timestamps.
do $$declare report_id uuid; begin
  for report_id in select id from public.reports order by id loop
    perform private.reconcile_report(report_id);
  end loop;
end; $$;
