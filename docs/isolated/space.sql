-- Extend only the existing isolated workspace installation. No grant on underlying group data.
alter table central_poster_private.journey_meetings drop constraint if exists journey_meetings_meeting_check;
alter table central_poster_private.journey_meetings add constraint journey_meetings_meeting_check
 check(meeting between 6 and 13 or (meeting=5 and activity like 'space:%'));

create or replace function central_poster_private.space_meeting(aid text)
returns int language sql stable set search_path=pg_catalog,central_poster_private as $$
 select max(meeting)::int from journey_meetings where activity='space:'||aid
$$;

create or replace function central_poster_private.space_manage(op text,p jsonb)
returns jsonb language plpgsql set search_path=pg_catalog,central_poster_private as $$
declare aid text:=p->>'activityId'; allowed jsonb; target int; current_meeting int;
begin
 if auth.uid() is null or p->>'program' is distinct from 'spacetech' then return '{"error":"denied"}'; end if;
 allowed:=public.research_group_workspace('list',p);
 if allowed is null or allowed ? 'error' or not exists(
  select from research_groups where program='spacetech' and activity_row_id=aid
 ) then return '{"error":"denied"}'; end if;
 perform pg_advisory_xact_lock(hashtextextended('space:'||aid,0));
 current_meeting:=space_meeting(aid);
 if op='space_open' then
  if coalesce(p->>'meeting','') !~ '^[5-9]$' then return '{"error":"invalid"}'; end if;
  target:=(p->>'meeting')::int;
  if current_meeting is null and target<9 and exists(
    select from poster_private.posters where activity_id=aid and (
      (state->'modules') ?| array['pitch','presentation'] or
      (target<8 and ((state->'modules') ? 'prompt' or coalesce(state->'media','{}')<>'{}' or
        exists(select from jsonb_each_text(coalesce(state->'values','{}')) v
          where key not in ('poster-project','poster-students','poster-class','poster-school') and coalesce(value,'')<>''))) or
      (target<7 and exists(select from jsonb_object_keys(coalesce(state->'research','{}')) k
        where k ~ '^q(1[6-9]|[2-9][0-9])-' or (target<6 and k ~ '^q1[2-5]-') or
          (k ~ '^q' and state#>>'{research,__worksheet}' is distinct from '2')))
    )
  ) then return '{"error":"history"}'; end if;
  insert into journey_meetings(activity,meeting,actor) values('space:'||aid,target,auth.uid()) on conflict do nothing;
  current_meeting:=greatest(current_meeting,target);
 end if;
 return jsonb_build_object('course','spacetech','meeting',current_meeting,'groups',
   (select jsonb_agg(jsonb_build_object('number',group_no) order by group_no)
    from research_groups where program='spacetech' and activity_row_id=aid));
end $$;

create or replace function central_poster_private.space_station_guard()
returns trigger language plpgsql security definer set search_path=pg_catalog,central_poster_private as $$
declare m int; k text; q int; before_sheet jsonb; after_sheet jsonb;
begin
 if new.state is not distinct from old.state or not exists(
  select from research_groups where poster_id=new.id and program='spacetech' and activity_row_id=new.activity_id
 ) then return new; end if;
 perform pg_advisory_xact_lock(hashtextextended('space:'||new.activity_id,0));
 m:=space_meeting(new.activity_id);
 if m is null or m>=9 then return new; end if;
 if m<8 and exists(
    select from jsonb_each_text(coalesce(new.state->'values','{}')||coalesce(old.state->'values','{}')) v
    where key not in ('poster-project','poster-students','poster-class','poster-school')
      and coalesce(new.state->'values'->>key,'')<>coalesce(old.state->'values'->>key,'')
 ) then raise exception 'Poster not open' using errcode='42501'; end if;
 if new.state#>'{modules,pitch}' is distinct from old.state#>'{modules,pitch}'
    or new.state#>'{modules,presentation}' is distinct from old.state#>'{modules,presentation}'
    or (m<8 and (new.state#>'{modules,prompt}' is distinct from old.state#>'{modules,prompt}'
      or coalesce(new.state->'media','{}')<>coalesce(old.state->'media','{}'))) then
    raise exception 'Station not open' using errcode='42501';
 end if;
 before_sheet:=coalesce(old.state->'research','{}');
 after_sheet:=coalesce(new.state->'research','{}');
 if m<7 and before_sheet<>after_sheet then
  for k in select jsonb_object_keys(before_sheet||after_sheet) loop
    if k ~ '^q[0-9]+-' and before_sheet->k is distinct from after_sheet->k then
      q:=substring(k from '^q([0-9]+)-')::int;
      if q>15 or (q>11 and m<6) or after_sheet->>'__worksheet' is distinct from '2' then
        raise exception 'Research meeting not open' using errcode='42501';
      end if;
    end if;
  end loop;
 end if;
 return new;
end $$;
drop trigger if exists space_station_guard on poster_private.posters;
create trigger space_station_guard before update of state on poster_private.posters
 for each row execute function central_poster_private.space_station_guard();
revoke all on function central_poster_private.space_manage(text,jsonb),central_poster_private.space_meeting(text),
 central_poster_private.space_station_guard() from public,anon,authenticated;
