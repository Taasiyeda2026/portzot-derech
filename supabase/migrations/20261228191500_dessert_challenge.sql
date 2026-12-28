-- Isolated dessert challenge; browser roles cannot access room data.
create table public.dessert_rooms (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null,
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '8 hours',
 lang text not null check(lang in ('he','ar')),
 stage int not null default 0 check(stage between 0 and 6),
 hat int not null default 0 check(hat between 0 and 6),
 remaining int not null default 180,
 started timestamptz,
 revision int not null default 0,
 teams jsonb not null
);
alter table public.dessert_rooms enable row level security;
revoke all on public.dessert_rooms from public, anon, authenticated;
grant select,insert,update,delete on public.dessert_rooms to service_role;

create function public.dessert_rpc(p_action text,p_actor uuid,p_token text,p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 r public.dessert_rooms;
 admin boolean := false;
 staff public.users;
 t jsonb;
 a jsonb;
 sizes jsonb;
 n int;
 i int;
 idx int;
 total int := 0;
 ids int[];
 shuffled jsonb;
 result jsonb;
 dur int[] := array[180,120,300,300,300,420,180];
 left_sec int;
 act text;
begin
 if p_action like 'teacher.%' then
  select * into staff from public.users where auth_user_id=p_actor and is_active=true;
  if not found then raise exception 'forbidden'; end if;
  admin := true;
 end if;
 if p_action='teacher.create' then
  sizes:=p_payload->'sizes';
  if jsonb_typeof(sizes) is distinct from 'array' then raise exception 'invalid_request'; end if;
  if jsonb_array_length(sizes) not between 3 and 15 then raise exception 'invalid_request'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_actor::text,738));
  if (select count(*) from public.dessert_rooms where owner_id=p_actor and created_at>now()-interval '1 hour')>=20 then raise exception 'rate_limited'; end if;
  delete from public.dessert_rooms where owner_id=p_actor and expires_at<now()-interval '1 day';
  a:='[]';
  i:=0;
  for t in select value from jsonb_array_elements(sizes) loop
   if jsonb_typeof(t)<>'number' or t::text !~ '^[2-6]$' then raise exception 'invalid_request'; end if;
   n:=t::text::int; total:=total+n; i:=i+1;
   ids:=case n when 2 then array[1,4] when 3 then (case when random()<0.5 then array[1,2,3] else array[1,4,5] end) when 4 then array[1,2,3,4] when 5 then array[1,2,3,4,5] else array[1,2,3,4,5,1+floor(random()*5)::int] end;
   select jsonb_agg(x order by random()) into shuffled from unnest(ids) x;
   a:=a||jsonb_build_array(jsonb_build_object('id',i,'size',n,'pos',0,'token',encode(extensions.gen_random_bytes(32),'hex'),'cards',shuffled));
  end loop;
  if total not between 15 and 30 then raise exception 'invalid_request'; end if;
  insert into public.dessert_rooms(owner_id,lang,teams) values(p_actor,case when p_payload->>'lang'='ar' then 'ar' else 'he' end,a) returning * into r;
 elsif p_action in ('teacher.state','teacher.control','team.state','team.card','team.hide') then
  if coalesce(p_payload->>'room','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'invalid_request'; end if;
  select * into r from public.dessert_rooms where id=(p_payload->>'room')::uuid for update;
  if not found or r.expires_at<=now() then raise exception 'room_unavailable'; end if;
  if admin then
   if r.owner_id<>p_actor and staff.role<>'admin' then raise exception 'forbidden'; end if;
  else
   if coalesce(p_token,'') !~ '^[0-9a-f]{64}$' then raise exception 'forbidden'; end if;
   select value, ordinality::int-1 into t,idx from jsonb_array_elements(r.teams) with ordinality where value->>'token'=p_token;
   if not found then raise exception 'forbidden'; end if;
  end if;
  if p_action='teacher.control' then
   if (p_payload->>'revision')::int is distinct from r.revision then raise exception 'stale'; end if;
   act:=p_payload->>'command';
   left_sec:=greatest(0,r.remaining-coalesce(floor(extract(epoch from clock_timestamp()-r.started))::int,0));
   case act
    when 'next' then
     if r.stage>=6 then raise exception 'invalid_phase'; end if;
     if r.stage=1 and exists(select 1 from jsonb_array_elements(r.teams) x where (x->>'pos')::int<(x->>'size')::int) then raise exception 'cards_pending'; end if;
     r.stage:=r.stage+1; r.remaining:=dur[r.stage+1]; r.started:=null; r.hat:=0;
    when 'start' then if r.started is null and r.remaining>0 then r.started:=clock_timestamp(); end if;
    when 'pause' then r.remaining:=left_sec; r.started:=null;
    when 'reset' then r.remaining:=dur[r.stage+1]; r.started:=null;
    when 'hat' then if r.stage<>5 or r.hat>=6 then raise exception 'invalid_phase'; end if; r.hat:=r.hat+1;
    when 'lang' then r.lang:=case when p_payload->>'lang'='ar' then 'ar' else 'he' end;
    else raise exception 'invalid_request';
   end case;
   r.revision:=r.revision+1;
   update public.dessert_rooms set stage=r.stage,hat=r.hat,remaining=r.remaining,started=r.started,revision=r.revision,lang=r.lang where id=r.id;
  elsif p_action in ('team.card','team.hide') then
   if r.stage<>1 or (t->>'pos')::int >= (t->>'size')::int then raise exception 'invalid_phase'; end if;
   if p_action='team.card' then return jsonb_build_object('card',t->'cards'->((t->>'pos')::int),'pos',t->'pos'); end if;
   if (p_payload->>'pos')::int is distinct from (t->>'pos')::int then raise exception 'stale'; end if;
   t:=jsonb_set(t,'{pos}',to_jsonb((t->>'pos')::int+1));
   r.teams:=jsonb_set(r.teams,array[idx::text],t);
   update public.dessert_rooms set teams=r.teams where id=r.id;
  end if;
 else raise exception 'invalid_request';
 end if;
 result:=jsonb_build_object('room',r.id,'stage',r.stage,'hat',r.hat,'lang',r.lang,'revision',r.revision,'remaining',greatest(0,r.remaining-coalesce(floor(extract(epoch from clock_timestamp()-r.started))::int,0)),'running',r.started is not null,'admin',admin);
 if admin then
  return result||jsonb_build_object('teams',(select jsonb_agg(x-'cards' order by (x->>'id')::int) from jsonb_array_elements(r.teams) x));
 end if;
 return result||jsonb_build_object('team',t-'cards'-'token')||case when r.stage>=4 then jsonb_build_object('cards',t->'cards') else '{}'::jsonb end;
end $$;
revoke all on function public.dessert_rpc(text,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.dessert_rpc(text,uuid,text,jsonb) to service_role;
