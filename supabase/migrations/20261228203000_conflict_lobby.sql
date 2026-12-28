-- Individual join lobby for Conflict. Separate from legacy team rooms.
create table public.conflict_rooms (
 id uuid primary key default gen_random_uuid(),
 code text unique not null,
 owner_id uuid not null,
 expected integer not null check(expected between 8 and 35),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '8 hours',
 stage integer not null default -1 check(stage between -1 and 7),
 hat integer not null default 0 check(hat between 0 and 6),
 remaining integer not null default 0,
 started timestamptz,
 revision integer not null default 0
);
create table public.conflict_players (
 room_id uuid not null references public.conflict_rooms(id) on delete cascade,
 token text not null check(token ~ '^[0-9a-f]{64}$'),
 team integer,
 card integer check(card between 1 and 5),
 primary key(room_id,token)
);
alter table public.conflict_rooms enable row level security;
alter table public.conflict_players enable row level security;
revoke all on public.conflict_rooms,public.conflict_players from public,anon,authenticated;
grant select,insert,update,delete on public.conflict_rooms,public.conflict_players to service_role;
create function public.conflict_rpc(p_action text,p_actor uuid,p_token text,p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 r public.conflict_rooms;
 staff public.users;
 p public.conflict_players;
 n int; k int; i int; j int; sz int; ix int:=1;
 ts text[]; ids int[]; sets int[][]:=array[array[1,2,3],array[1,4,5],array[2,3,4],array[1,2,5],array[3,4,5]];
 result jsonb; c text; cmd text; left_sec int;
 dur int[]:=array[180,120,300,300,300,420,180,0];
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
  if n not between 8 and 35 then raise exception 'invalid_request'; end if;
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
      if k not between 8 and 35 or k<n then raise exception 'invalid_request'; end if;
      r.expected:=k;
     when 'activate' then
      if r.stage<>-1 or n<>r.expected or n not between 8 and 35 then raise exception 'not_ready'; end if;
      k:=n/3;
      select array_agg(token order by random()) into ts from public.conflict_players where room_id=r.id;
      for i in 1..k loop
       sz:=3+case when i<=n%3 then 1 else 0 end;
       if sz=3 then
        j:=1+floor(random()*5)::int;
        ids:=array[sets[j][1],sets[j][2],sets[j][3]];
       else
        ids:=array[1,2,3,4];
       end if;
       select array_agg(v order by random()) into ids from unnest(ids) v;
       for j in 1..sz loop
        update public.conflict_players set team=i,card=ids[j] where room_id=r.id and token=ts[ix];
        ix:=ix+1;
       end loop;
      end loop;
      r.stage:=0;r.remaining:=dur[1];r.started:=null;
     when 'next' then
      if r.stage<0 or r.stage>=7 then raise exception 'invalid_phase'; end if;
      r.stage:=r.stage+1;r.remaining:=dur[r.stage+1];r.started:=null;r.hat:=0;
     when 'start' then
      if r.stage not between 0 and 6 then raise exception 'invalid_phase'; end if;
      if r.started is null and r.remaining>0 then r.started:=clock_timestamp(); end if;
     when 'pause' then
      if r.stage not between 0 and 6 then raise exception 'invalid_phase'; end if;
      r.remaining:=left_sec;r.started:=null;
     when 'reset' then
      if r.stage not between 0 and 6 then raise exception 'invalid_phase'; end if;
      r.remaining:=dur[r.stage+1];r.started:=null;
     when 'hat' then
      if r.stage<>5 or r.hat>=6 then raise exception 'invalid_phase'; end if;
      r.hat:=r.hat+1;
     else raise exception 'invalid_request';
    end case;
    r.revision:=r.revision+1;
    update public.conflict_rooms set expected=r.expected,stage=r.stage,hat=r.hat,remaining=r.remaining,started=r.started,revision=r.revision where id=r.id;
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
 result:=jsonb_build_object('room',r.id,'stage',r.stage,'hat',r.hat,'revision',r.revision,'remaining',greatest(0,r.remaining-coalesce(floor(extract(epoch from clock_timestamp()-r.started))::int,0)),'running',r.started is not null,'admin',is_staff);
 if is_staff then
  return result||jsonb_build_object('code',r.code,'expected',r.expected,'joined',(select count(*) from public.conflict_players where room_id=r.id),'teams',coalesce((select jsonb_agg(jsonb_build_object('id',team,'size',sz) order by team) from (select team,count(*) sz from public.conflict_players where room_id=r.id and team is not null group by team) x),'[]'::jsonb));
 end if;
 return result||case when r.stage>=0 then jsonb_build_object('team',p.team,'card',p.card) else '{}'::jsonb end||case when r.stage>=4 then jsonb_build_object('cards',(select jsonb_agg(card order by card) from public.conflict_players where room_id=r.id and team=p.team)) else '{}'::jsonb end;
end $$;
revoke all on function public.conflict_rpc(text,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.conflict_rpc(text,uuid,text,jsonb) to service_role;
