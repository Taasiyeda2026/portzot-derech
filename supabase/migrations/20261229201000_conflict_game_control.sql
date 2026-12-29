-- Shared game-stage clock and durable twist event. Existing assignments remain unchanged.
alter table public.conflict_rooms add column twist_revision integer;
create or replace function public.conflict_rpc(p_action text,p_actor uuid,p_token text,p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 r public.conflict_rooms;
 staff public.users;
 p public.conflict_players;
 n int; k int; i int; j int; sz int; ix int:=1;
 ts text[]; ids int[]; plan_idx int; plan_cycle int[];
 -- Preserve the proposed interest sets; order the contrasting interests first for small teams.
 sets int[][]:=array[array[1,2,3,4],array[3,6,8,7],array[2,7,4,6],array[1,5,7,4],array[3,4,1,2],array[2,7,6,4],array[1,5,4,7],array[3,4,1,2],array[3,6,8,7]];
 dessert_sets int[][]:=array[array[1,2,3],array[4,5,6],array[7,2,8],array[1,4,10],array[3,9,11],array[5,12,4],array[7,11,6],array[10,8,9],array[1,12,8]];
 result jsonb; c text; cmd text; left_sec int; sample_at timestamptz;
 dur int[]:=array[300,480,360,360];
 is_staff boolean:=p_action like 'teacher.%';
begin
 if is_staff then
  select * into staff from public.users where auth_user_id=p_actor and is_active=true;
  if not found then raise exception 'forbidden'; end if;
  if p_action='teacher.me' then return jsonb_build_object('ok',true); end if;
 else
  if coalesce(p_token,'') !~ '^[0-9a-f]{64}$' then raise exception 'forbidden'; end if;
 end if;
 if p_action='teacher.create' then
  if coalesce(p_payload->>'expected','') !~ '^[0-9]{1,2}$' then raise exception 'invalid_request'; end if;
  n:=(p_payload->>'expected')::int;
  if n not between 1 and 35 then raise exception 'invalid_request'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_actor::text,739));
  if (select count(*) from public.conflict_rooms where owner_id=p_actor and created_at>now()-interval '1 hour')>=20 then raise exception 'rate_limited'; end if;
  delete from public.conflict_rooms where owner_id=p_actor and expires_at<now()-interval '1 day';
  loop
   c:=upper(encode(extensions.gen_random_bytes(4),'hex'));
   begin
    insert into public.conflict_rooms(code,owner_id,expected) values(c,p_actor,n) returning * into r;
    exit;
   exception when unique_violation then null;
   end;
  end loop;
 else
  if p_action='player.join' then
   select * into r from public.conflict_rooms where code=upper(p_payload->>'code') for update;
  else
   if coalesce(p_payload->>'room','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'invalid_request'; end if;
   select * into r from public.conflict_rooms where id=(p_payload->>'room')::uuid for update;
  end if;
  if not found or r.expires_at<=now() then raise exception 'room_unavailable'; end if;
  if is_staff then
   if r.owner_id<>p_actor and staff.role<>'admin' then raise exception 'forbidden'; end if;
   if p_action='teacher.control' then
    if (p_payload->>'revision')::int is distinct from r.revision then raise exception 'stale'; end if;
    cmd:=p_payload->>'command';
    select count(*) into n from public.conflict_players where room_id=r.id;
    left_sec:=greatest(0,r.remaining-coalesce(floor(extract(epoch from clock_timestamp()-r.started))::int,0));
    case cmd
     when 'expected' then
      if r.stage<>-1 or coalesce(p_payload->>'expected','') !~ '^[0-9]{1,2}$' then raise exception 'invalid_phase'; end if;
      k:=(p_payload->>'expected')::int;
      if k not between 1 and 35 or k<n then raise exception 'invalid_request'; end if;
      r.expected:=k;
     when 'activate' then
      if r.stage<>-1 or n<>r.expected or n not between 1 and 35 then raise exception 'not_ready'; end if;
      k:=case when n=5 then 2 else greatest(1,n/3) end;
      select array_agg(token order by random()) into ts from public.conflict_players where room_id=r.id;
      -- Shuffle without replacement for the first nine teams; repeat only if necessary.
      select array_agg(v order by random()) into r.team_plan_ids from generate_series(1,9) v;
      if k>9 then
       select array_agg(v order by random()) into plan_cycle from generate_series(1,9) v where v<>r.team_plan_ids[9];
       r.team_plan_ids:=r.team_plan_ids||plan_cycle;
      end if;
      r.team_plan_ids:=r.team_plan_ids[1:k];
      for i in 1..k loop
       sz:=n/k+case when i<=n%k then 1 else 0 end;
       plan_idx:=r.team_plan_ids[i];
       ids:=array[sets[plan_idx][1],sets[plan_idx][2],sets[plan_idx][3],sets[plan_idx][4]];
       if sz=1 then
        ids:=array[ids[1+floor(random()*4)::int]];
       else
        ids:=ids[1:sz];
       end if;
       select array_agg(v order by random()) into ids from unnest(ids) v;
       for j in 1..sz loop
        update public.conflict_players set team=i,card=ids[j] where room_id=r.id and token=ts[ix];
        ix:=ix+1;
       end loop;
      end loop;
      r.stage:=0;r.remaining:=dur[1];r.started:=clock_timestamp();r.card_plan_version:=2;r.twist_revision:=null;
     when 'stage_0','stage_1','stage_3' then
      if r.stage not between 0 and 3 then raise exception 'invalid_phase'; end if;
      i:=right(cmd,1)::int;
      if i=r.stage then raise exception 'invalid_phase'; end if;
      r.stage:=i;r.remaining:=dur[i+1];r.started:=null;
      if i<2 then r.twist_revision:=null; end if;
     when 'twist' then
      if r.stage not between 0 and 3 or r.stage=2 then raise exception 'invalid_phase'; end if;
      r.stage:=2;r.remaining:=dur[3];r.started:=clock_timestamp();r.twist_revision:=r.revision+1;
     when 'timer_start' then
      if r.stage not between 0 and 3 or left_sec<=0 or (r.started is not null and left_sec>0) then raise exception 'invalid_phase'; end if;
      r.remaining:=left_sec;r.started:=clock_timestamp();
     when 'timer_pause' then
      if r.stage not between 0 and 3 or r.started is null then raise exception 'invalid_phase'; end if;
      r.remaining:=left_sec;r.started:=null;
     when 'timer_reset' then
      if r.stage not between 0 and 3 then raise exception 'invalid_phase'; end if;
      r.remaining:=dur[r.stage+1];r.started:=null;
     when 'reset' then
      if r.stage not between 0 and 6 then raise exception 'invalid_phase'; end if;
      update public.conflict_players set team=null,card=null where room_id=r.id;
      r.stage:=-1;r.remaining:=0;r.started:=null;r.hat:=0;r.team_plan_ids:=null;r.twist_revision:=null;
     when 'close' then
      if r.stage=7 then raise exception 'invalid_phase'; end if;
      update public.conflict_players set team=null,card=null where room_id=r.id;
      r.stage:=7;r.remaining:=0;r.started:=null;r.hat:=0;r.team_plan_ids:=null;r.twist_revision:=null;
     else raise exception 'invalid_request';
    end case;
    r.revision:=r.revision+1;
    update public.conflict_rooms set expected=r.expected,stage=r.stage,hat=r.hat,remaining=r.remaining,started=r.started,revision=r.revision,card_plan_version=r.card_plan_version,team_plan_ids=r.team_plan_ids,twist_revision=r.twist_revision where id=r.id;
   elsif p_action<>'teacher.state' then raise exception 'invalid_request';
   end if;
  else
   select * into p from public.conflict_players where room_id=r.id and token=p_token;
   if not found then
    if p_action<>'player.join' or r.stage<>-1 then raise exception 'room_closed'; end if;
    if (select count(*) from public.conflict_players where room_id=r.id)>=r.expected then raise exception 'room_full'; end if;
    insert into public.conflict_players(room_id,token) values(r.id,p_token) returning * into p;
   end if;
   if p_action not in ('player.join','player.state') then raise exception 'invalid_request'; end if;
  end if;
 end if;
 sample_at:=clock_timestamp();
 left_sec:=greatest(0,r.remaining-coalesce(floor(extract(epoch from sample_at-r.started))::int,0));
 result:=jsonb_build_object('room',r.id,'stage',r.stage,'hat',r.hat,'revision',r.revision,'remaining',left_sec,'running',r.started is not null and left_sec>0,'admin',is_staff,'server_ms',floor(extract(epoch from sample_at)*1000)::bigint,'deadline_ms',case when r.started is not null then floor(extract(epoch from (r.started+make_interval(secs=>r.remaining)))*1000)::bigint else null end,'twist_revision',r.twist_revision);
 if is_staff then
  return result||jsonb_build_object('code',r.code,'expected',r.expected,'joined',(select count(*) from public.conflict_players where room_id=r.id),'teams',coalesce((select jsonb_agg(jsonb_build_object('id',x.team,'size',x.sz)||case when r.card_plan_version=2 then jsonb_build_object('desserts',to_jsonb(array[dessert_sets[r.team_plan_ids[x.team]][1],dessert_sets[r.team_plan_ids[x.team]][2],dessert_sets[r.team_plan_ids[x.team]][3]])) else '{}'::jsonb end order by x.team) from (select team,count(*) sz from public.conflict_players where room_id=r.id and team is not null group by team) x),'[]'::jsonb));
 end if;
 -- Resolve the dessert selection exclusively from the authenticated participant's saved team.
 return result||case when r.stage between 0 and 6 then
  jsonb_build_object('team',p.team,'card',p.card)||
  case when r.card_plan_version=2 and r.team_plan_ids[p.team] between 1 and 9 then
   jsonb_build_object('desserts',to_jsonb(array[dessert_sets[r.team_plan_ids[p.team]][1],dessert_sets[r.team_plan_ids[p.team]][2],dessert_sets[r.team_plan_ids[p.team]][3]]))
  else '{}'::jsonb end
 else '{}'::jsonb end;
end $$;
revoke all on function public.conflict_rpc(text,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.conflict_rpc(text,uuid,text,jsonb) to service_role;
