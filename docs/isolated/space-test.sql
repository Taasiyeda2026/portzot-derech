-- Disposable PostgreSQL fixture only
begin;
insert into public.activities(row_id,emp_id,school,school_id,gefen_number,activity_season,activity_name,instructor_name,activity_manager)
values ('space-test',101,'Synthetic',1,'57651','school_2027','ספין־אוף','Instructor','Manager');
insert into public.activity_idea_settings(activity_id,is_required,template_key)
 select id,true,'general' from public.activities where row_id='space-test';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000101',true);
do $$
declare p jsonb:='{"program":"spacetech","activityId":"space-test"}'; r jsonb;
begin
 r:=public.research_group_workspace('create',p||'{"count":2,"requestId":"60000000-0000-0000-0000-400000000005"}'::jsonb);
 if r->>'created' is distinct from '2' then raise exception 'create %',r->>'error';end if;
 perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000102',true);
 if public.research_group_workspace('space_open',p||'{"meeting":9}'::jsonb)->>'error' is distinct from 'denied' then raise exception 'unauthorized';end if;
 perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000101',true);
 for i in 1..2 loop
  r:=public.research_group_workspace('space_open',p||'{"meeting":5}'::jsonb);
  if r->>'meeting' is distinct from '5' or jsonb_array_length(r->'groups')<>2 then raise exception 'opening %',r;end if;
 end loop;
end $$;
reset role;
do $$
declare p jsonb:='{"program":"spacetech","activityId":"space-test"}';r jsonb;
begin
 if (select count(*) from central_poster_private.journey_meetings where activity='space:space-test')<>1 then raise exception 'duplicate';end if;
 update poster_private.posters set state=state||'{"research":{"__worksheet":2,"q1-0":"ok"}}' where activity_id='space-test';
 begin
  update poster_private.posters set state=jsonb_set(state,'{research,q24-0}','"early"') where activity_id='space-test';
  raise exception 'early summary allowed';
 exception when insufficient_privilege then null;end;
 r:=public.research_group_workspace('space_open',p||'{"meeting":7}'::jsonb);
 update poster_private.posters set state=jsonb_set(state,'{research,q24-0}','"ok"') where activity_id='space-test';
 begin
  update poster_private.posters set state=state||'{"modules":{"prompt":{"state":{}}}}' where activity_id='space-test';
  raise exception 'early prompt allowed';
 exception when insufficient_privilege then null;end;
 begin
  update poster_private.posters set state=state||'{"values":{"solution":"early"}}' where activity_id='space-test';
  raise exception 'early poster allowed';
 exception when insufficient_privilege then null;end;
 r:=public.research_group_workspace('space_open',p||'{"meeting":8}'::jsonb);
 update poster_private.posters set state=state||'{"modules":{"prompt":{"state":{}}}}' where activity_id='space-test';
 begin
  update poster_private.posters set state=jsonb_set(state,'{modules,pitch}','{}') where activity_id='space-test';
  raise exception 'early pitch allowed';
 exception when insufficient_privilege then null;end;
 r:=public.research_group_workspace('space_open',p||'{"meeting":9}'::jsonb);
 update poster_private.posters set state=jsonb_set(state,'{modules,pitch}','{}') where activity_id='space-test';
 if public.research_group_workspace('space_open',p||'{"meeting":6}'::jsonb)->>'meeting' is distinct from '9' then raise exception 'regression';end if;
end $$;
select 'PASS instructor, two groups, idempotence and 5–9 gates';
rollback;
