-- HIT or SKIP? — live product trivia (meeting 6). Additive and isolated:
-- no Inspiration/Pairing object is touched. Apply to the DASHBOARD project
-- (szinlhjuwyiyszdpsdop) only after review and explicit production approval.
--
-- Security model (same as Pairing): no client role can read these tables or
-- call the gateway RPC. The hit-or-skip Edge function verifies staff JWTs with
-- Auth.getUser and passes p_actor; participants/display use room-scoped random
-- bearer tokens whose SHA-256 is all the database keeps (display key excepted:
-- it is a read-only, owner-visible projector key).
create schema if not exists hos_private;
revoke all on schema hos_private from public,anon,authenticated;
grant usage on schema hos_private to service_role;

-- Product keys are the existing reels images (product-reels-images/<key>.webp).
create function hos_private.product_keys() returns text[]
language sql immutable set search_path='' as $$
 select array['stanley','raincoat','rhode','starface','bangs','shoes','waze','kitchen','headphones','noodles','food','airtag','umbrella','lipstick','moovit','hat','jbl','sleep','toilet']
$$;

create table public.hos_questions (
 id uuid primary key default gen_random_uuid(),
 product_key text not null check(product_key = any(hos_private.product_keys())),
 prompt text not null default '' check(length(prompt)<=300),
 options jsonb not null default '["","","",""]' check(jsonb_typeof(options)='array' and jsonb_array_length(options)=4),
 correct smallint check(correct between 0 and 3),
 explanation text not null default '' check(length(explanation)<=600),
 time_limit integer check(time_limit between 5 and 120),
 sort_order integer not null default 0,
 status text not null default 'draft' check(status in ('draft','active')),
 test_only boolean not null default false,
 updated_by uuid,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index hos_questions_order on public.hos_questions(sort_order,created_at);

create table public.hos_rooms (
 id uuid primary key default gen_random_uuid(),
 code text not null check(code ~ '^[0-9]{6}$'),
 owner_id uuid not null references auth.users(id) on delete cascade,
 topic text unique not null default 'hos:'||encode(extensions.gen_random_bytes(24),'hex'),
 staff_topic text unique not null default 'hos-staff:'||encode(extensions.gen_random_bytes(24),'hex'),
 display_key text unique not null default encode(extensions.gen_random_bytes(24),'hex'),
 phase text not null default 'lobby' check(phase in ('lobby','question','reveal','leaderboard','finished')),
 step integer not null default 0,
 current_index integer not null default -1,
 question_started_at timestamptz,
 question_deadline timestamptz,
 settings jsonb not null,
 test_mode boolean not null default false,
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '8 hours',
 finished_at timestamptz
);
create index hos_rooms_code on public.hos_rooms(code,expires_at);
create index hos_rooms_owner on public.hos_rooms(owner_id,created_at desc);
create index hos_rooms_created on public.hos_rooms(created_at);

-- Immutable snapshot taken when the room opens: bank edits never change a game.
create table public.hos_room_questions (
 room_id uuid not null references public.hos_rooms(id) on delete cascade,
 position integer not null check(position>=0),
 question_id uuid not null,
 product_key text not null,
 prompt text not null,
 options jsonb not null,
 correct smallint not null check(correct between 0 and 3),
 explanation text not null,
 time_limit integer,
 primary key(room_id,position)
);

create table public.hos_players (
 id uuid primary key default gen_random_uuid(),
 room_id uuid not null references public.hos_rooms(id) on delete cascade,
 token_hash text not null unique,
 nickname text not null check(length(nickname) between 1 and 20),
 created_at timestamptz not null default now(),
 last_seen timestamptz not null default now(),
 removed_at timestamptz,
 unique(room_id,id)
);
create unique index hos_players_nickname on public.hos_players(room_id,lower(nickname)) where removed_at is null;

-- One row per player per question: the primary key itself forbids double scoring.
create table public.hos_answers (
 room_id uuid not null,
 player_id uuid not null,
 position integer not null,
 choice smallint not null check(choice between 0 and 3),
 answered_at timestamptz not null,
 elapsed_ms integer not null check(elapsed_ms>=0),
 is_correct boolean not null,
 points integer not null check(points>=0),
 primary key(room_id,player_id,position),
 foreign key(room_id,player_id) references public.hos_players(room_id,id) on delete cascade,
 foreign key(room_id,position) references public.hos_room_questions(room_id,position) on delete cascade
);
create table hos_private.rate_limits(key text primary key, window_start timestamptz not null, requests integer not null);

do $$ declare t text; begin
 foreach t in array array['hos_questions','hos_rooms','hos_room_questions','hos_players','hos_answers'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant all on public.%I to service_role',t);
 end loop;
end $$;
grant all on all tables in schema hos_private to service_role;

create function public.hos_rate_limit(p_key text,p_limit integer) returns boolean
language plpgsql set search_path='' as $$
declare n integer; begin
 insert into hos_private.rate_limits as r values(p_key,date_trunc('minute',now()),1)
 on conflict(key) do update set requests=case when r.window_start=date_trunc('minute',now()) then r.requests+1 else 1 end,window_start=date_trunc('minute',now()) returning requests into n;
 return n<=p_limit;
end $$;

create function hos_private.hash(p_value text) returns text
language sql immutable strict set search_path='' as $$ select encode(sha256(convert_to(p_value,'UTF8')),'hex') $$;

-- Normalises room settings. Defaults are the proposed (not yet final) model.
create function hos_private.settings(p jsonb) returns jsonb
language plpgsql immutable set search_path='' as $$
declare s jsonb:=coalesce(p,'{}'); pc integer; sb integer; tl integer; lb jsonb; begin
 if jsonb_typeof(s)<>'object' then raise exception 'invalid_settings'; end if;
 begin
  pc:=coalesce((s->>'points_correct')::integer,1000);
  sb:=coalesce((s->>'speed_bonus')::integer,500);
  tl:=coalesce((s->>'time_limit')::integer,30);
 exception when others then raise exception 'invalid_settings'; end;
 lb:=coalesce(s->'leaderboard_after','[3,6,9]');
 if pc not between 0 and 10000 or sb not between 0 and 5000 or tl not between 5 and 120 or jsonb_typeof(lb)<>'array' or jsonb_array_length(lb)>50
  or exists(select 1 from jsonb_array_elements(lb) v where jsonb_typeof(v)<>'number' or (v::text)!~'^[0-9]{1,3}$' or v::text::integer<1)
 then raise exception 'invalid_settings'; end if;
 return jsonb_build_object('points_correct',pc,'speed_bonus',sb,'time_limit',tl,
  'leaderboard_after',(select coalesce(jsonb_agg(distinct v::text::integer),'[]') from jsonb_array_elements(lb) v));
end $$;

-- Returns null when a question may be activated / played, else an error code.
create function hos_private.question_problem(q public.hos_questions) returns text
language sql immutable set search_path='' as $$
 select case
  when not (q.product_key = any(hos_private.product_keys())) then 'product'
  when length(btrim(q.prompt)) not between 1 and 300 then 'prompt'
  when jsonb_typeof(q.options)<>'array' or jsonb_array_length(q.options)<>4
   or exists(select 1 from jsonb_array_elements(q.options) o where jsonb_typeof(o)<>'string' or length(btrim(o#>>'{}')) not between 1 and 80)
   or (select count(distinct lower(btrim(o#>>'{}'))) from jsonb_array_elements(q.options) o)<>4 then 'options'
  when q.correct is null or q.correct not between 0 and 3 then 'correct'
  when length(btrim(q.explanation)) not between 1 and 600 then 'explanation'
  when q.time_limit is not null and q.time_limit not between 5 and 120 then 'time_limit'
 end
$$;

create function hos_private.emit(p_topic text) returns void
language plpgsql set search_path='' as $$ begin
 perform realtime.send('{"changed":true}'::jsonb,'invalidate',p_topic,false);
exception when others then null; -- Broadcast is only a hint; polling is the fallback.
end $$;

-- Deterministic ranking. Ties: score, then number of correct answers, then the
-- smaller total server-measured response time of correct answers. Players equal
-- on all three share a rank; display order then follows join time.
create function hos_private.ranking(p_room uuid) returns table(player_id uuid,nickname text,score integer,correct integer,correct_ms bigint,rank integer,ord integer)
language sql stable set search_path='' as $$
 select s.id,s.nickname,s.score,s.correct,s.correct_ms,
  (rank() over(order by s.score desc,s.correct desc,s.correct_ms asc))::integer,
  (row_number() over(order by s.score desc,s.correct desc,s.correct_ms asc,s.created_at,s.id))::integer
 from (select p.id,p.nickname,p.created_at,coalesce(sum(a.points),0)::integer score,count(*) filter(where a.is_correct)::integer correct,
  coalesce(sum(a.elapsed_ms) filter(where a.is_correct),0)::bigint correct_ms
  from public.hos_players p join public.hos_rooms r on r.id=p.room_id
  -- Only rounds already closed count: an open round must not leak correctness
  -- through a changing score or rank.
  left join public.hos_answers a on a.room_id=p.room_id and a.player_id=p.id
   and (a.position<r.current_index or (a.position=r.current_index and r.phase<>'question'))
  where p.room_id=p_room and p.removed_at is null group by p.id) s
$$;

create function hos_private.leaderboard(p_room uuid,p_limit integer) returns jsonb
language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('nickname',nickname,'score',score,'correct',correct,'rank',rank) order by ord),'[]')
 from hos_private.ranking(p_room) where ord<=p_limit
$$;

-- Projection shared by teacher, display and participants. The correct answer
-- and explanation are present ONLY after the round was closed by the server.
create function hos_private.public_state(p_room uuid) returns jsonb
language plpgsql stable set search_path='' as $$
declare r public.hos_rooms; q public.hos_room_questions; total integer; active integer; answered integer; result jsonb; revealed boolean; begin
 select * into r from public.hos_rooms where id=p_room;
 select count(*) into total from public.hos_room_questions where room_id=p_room;
 select count(*) into active from public.hos_players where room_id=p_room and removed_at is null;
 result:=jsonb_build_object('phase',case when r.expires_at<=now() and r.phase<>'finished' then 'finished' else r.phase end,
  'step',r.step,'current_index',r.current_index,'total',total,'code',r.code,'test_mode',r.test_mode,
  'server_now',clock_timestamp(),'players',active,'expires_at',r.expires_at);
 if r.current_index>=0 then
  select * into q from public.hos_room_questions where room_id=p_room and position=r.current_index;
  select count(*) into answered from public.hos_answers a join public.hos_players p on p.id=a.player_id and p.removed_at is null where a.room_id=p_room and a.position=r.current_index;
  revealed:=r.phase<>'question';
  result:=result||jsonb_build_object('answered',answered,'question',jsonb_build_object(
   'position',q.position,'product_key',q.product_key,'prompt',q.prompt,'options',q.options,
   'started_at',r.question_started_at,'deadline',r.question_deadline,
   'open',r.phase='question' and clock_timestamp()<=r.question_deadline and r.expires_at>now()));
  if revealed then
   result:=jsonb_set(result,'{question}',(result->'question')||jsonb_build_object('correct',q.correct,'explanation',q.explanation,
    'distribution',(select jsonb_agg((select count(*) from public.hos_answers a join public.hos_players p on p.id=a.player_id and p.removed_at is null where a.room_id=p_room and a.position=r.current_index and a.choice=c)) from generate_series(0,3) c)));
  end if;
 end if;
 if r.phase in ('leaderboard','finished') or r.expires_at<=now() then result:=result||jsonb_build_object('leaderboard',hos_private.leaderboard(p_room,10)); end if;
 if r.phase='finished' or r.expires_at<=now() then result:=result||jsonb_build_object('podium',hos_private.leaderboard(p_room,3)); end if;
 return result;
end $$;

create function hos_private.teacher_state(p_room uuid) returns jsonb
language sql stable set search_path='' as $$
 select hos_private.public_state(r.id)||jsonb_build_object('room_id',r.id,'topic',r.staff_topic,'display_key',r.display_key,'settings',r.settings,
  'created_at',r.created_at,
  'players_list',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'nickname',p.nickname,'last_seen',p.last_seen,
    'score',k.score,'rank',k.rank,'answered',exists(select 1 from public.hos_answers a where a.room_id=r.id and a.player_id=p.id and a.position=r.current_index)) order by k.ord)
   from public.hos_players p join hos_private.ranking(r.id) k on k.player_id=p.id where p.room_id=r.id and p.removed_at is null),'[]'))
 from public.hos_rooms r where r.id=p_room
$$;

create function hos_private.player_state(p_player uuid) returns jsonb
language plpgsql stable set search_path='' as $$
declare p public.hos_players; r public.hos_rooms; base jsonb; k record; a public.hos_answers; me jsonb; begin
 select * into p from public.hos_players where id=p_player;
 select * into r from public.hos_rooms where id=p.room_id;
 base:=hos_private.public_state(r.id)||jsonb_build_object('topic',r.topic);
 select * into k from hos_private.ranking(r.id) x where x.player_id=p.id;
 me:=jsonb_build_object('id',p.id,'nickname',p.nickname,'score',k.score,'correct',k.correct,'rank',k.rank);
 if r.current_index>=0 then
  select * into a from public.hos_answers where room_id=r.id and player_id=p.id and position=r.current_index;
  if found then
   me:=me||jsonb_build_object('answer',jsonb_build_object('position',a.position,'choice',a.choice,'accepted',true));
   if r.phase<>'question' then me:=jsonb_set(me,'{answer}',(me->'answer')||jsonb_build_object('is_correct',a.is_correct,'points',a.points)); end if;
  end if;
 end if;
 -- Participants see only the top five, not the whole class list.
 if base ? 'leaderboard' then base:=jsonb_set(base,'{leaderboard}',hos_private.leaderboard(r.id,5)); end if;
 return base||jsonb_build_object('me',me);
end $$;

create function hos_private.new_code() returns text
language plpgsql volatile set search_path='' as $$
declare c text; begin
 for i in 1..40 loop
  c:=lpad(((('x'||encode(extensions.gen_random_bytes(4),'hex'))::bit(32)::bigint % 900000)+100000)::text,6,'0');
  if not exists(select 1 from public.hos_rooms where code=c and expires_at>now()-interval '1 hour') then return c; end if;
 end loop;
 raise exception 'server_error';
end $$;

create function hos_private.open_question(p_room uuid,p_index integer) returns void
language plpgsql set search_path='' as $$
declare r public.hos_rooms; q public.hos_room_questions; limit_s integer; t timestamptz:=clock_timestamp(); begin
 select * into r from public.hos_rooms where id=p_room;
 select * into q from public.hos_room_questions where room_id=p_room and position=p_index;
 limit_s:=coalesce(q.time_limit,(r.settings->>'time_limit')::integer,30);
 update public.hos_rooms set phase='question',current_index=p_index,question_started_at=t,
  question_deadline=t+make_interval(secs=>limit_s) where id=p_room;
end $$;

create function public.hos_rpc(p_action text,p_actor uuid default null,p_token text default null,p_payload jsonb default '{}') returns jsonb
language plpgsql set search_path='' as $$
declare staff public.users; r public.hos_rooms; p public.hos_players; q public.hos_room_questions; bank public.hos_questions;
 a public.hos_answers; total integer; v_id uuid; v_choice integer; v_pos integer; now_ts timestamptz; elapsed integer; limit_ms integer; problem text; n integer;
begin
 if p_action like 'teacher.%' or p_action like 'admin.%' then
  if (select count(*) from public.users where auth_user_id=p_actor and is_active=true)<>1 then raise exception 'forbidden'; end if;
  select * into staff from public.users where auth_user_id=p_actor and is_active=true;
  if p_action like 'admin.%' and staff.role<>'admin' then raise exception 'forbidden'; end if;
  if p_payload ? 'room_id' then
   begin v_id:=(p_payload->>'room_id')::uuid; exception when others then raise exception 'invalid_request'; end;
   -- Owner only; admin may supervise any room (same model as Inspiration).
   if p_action='teacher.state' then -- read-only polling takes no lock
    select * into r from public.hos_rooms where id=v_id and (owner_id=p_actor or staff.role='admin');
   else
    select * into r from public.hos_rooms where id=v_id and (owner_id=p_actor or staff.role='admin') for update;
   end if;
   if not found then raise exception 'forbidden'; end if;
  end if;
 end if;

 if p_action='teacher.me' then
  return jsonb_build_object('name',coalesce(nullif(staff.full_name,''),staff.name),'is_admin',staff.role='admin','can_manage',true);

 elsif p_action='teacher.rooms' then
  return jsonb_build_object('rooms',coalesce((select jsonb_agg(jsonb_build_object('room_id',x.id,'code',x.code,'phase',case when x.expires_at<=now() and x.phase<>'finished' then 'finished' else x.phase end,'created_at',x.created_at,'test_mode',x.test_mode,'mine',x.owner_id=p_actor,
    'players',(select count(*) from public.hos_players where room_id=x.id and removed_at is null)) order by x.created_at desc)
   from (select * from public.hos_rooms where (owner_id=p_actor or staff.role='admin') and created_at>now()-interval '24 hours' order by created_at desc limit 30) x),'[]'));

 elsif p_action='teacher.create' then
  if (select count(*) from public.hos_rooms where owner_id=p_actor and created_at>now()-interval '1 hour')>=20 then raise exception 'rate_limited'; end if;
  insert into public.hos_rooms(code,owner_id,settings,test_mode)
   values(hos_private.new_code(),p_actor,hos_private.settings(p_payload->'settings'),coalesce((p_payload->>'test_mode')::boolean,false)) returning * into r;
  insert into public.hos_room_questions(room_id,position,question_id,product_key,prompt,options,correct,explanation,time_limit)
   select r.id,(row_number() over(order by src.sort_order,src.created_at,src.id))::integer-1,src.id,src.product_key,btrim(src.prompt),
    (select jsonb_agg(btrim(o#>>'{}') order by i) from jsonb_array_elements(src.options) with ordinality x(o,i)),src.correct,btrim(src.explanation),src.time_limit
   from public.hos_questions src where src.status='active' and src.test_only=r.test_mode and hos_private.question_problem(src) is null
   order by src.sort_order,src.created_at,src.id limit 50;
  if not found then raise exception 'no_questions'; end if;
  return hos_private.teacher_state(r.id);

 elsif p_action='teacher.state' then
  if r.id is null then raise exception 'invalid_request'; end if;
  return hos_private.teacher_state(r.id);

 elsif p_action in ('teacher.settings','teacher.start','teacher.close','teacher.next','teacher.leaderboard','teacher.finish','teacher.kick','teacher.rename') then
  if r.id is null then raise exception 'invalid_request'; end if;
  if r.expires_at<=now() then raise exception 'room_expired'; end if;
  if r.phase='finished' then raise exception 'invalid_phase'; end if;
  select count(*) into total from public.hos_room_questions where room_id=r.id;
  -- Phase transitions carry the step the teacher saw. A stale or repeated
  -- click (double click, second tab) is a no-op that returns current state.
  if p_action in ('teacher.start','teacher.close','teacher.next','teacher.leaderboard') and (p_payload->>'step') is distinct from r.step::text then
   return hos_private.teacher_state(r.id);
  end if;
  if p_action='teacher.settings' then
   if r.phase<>'lobby' then raise exception 'invalid_phase'; end if;
   update public.hos_rooms set settings=hos_private.settings(p_payload->'settings') where id=r.id;
  elsif p_action='teacher.start' then
   if r.phase<>'lobby' then raise exception 'invalid_phase'; end if;
   perform hos_private.open_question(r.id,0);
  elsif p_action='teacher.close' then
   if r.phase<>'question' then raise exception 'invalid_phase'; end if;
   -- Runs under the room row lock held since the authorization step, so no
   -- answer can be committed between this check and the phase change.
   update public.hos_rooms set phase='reveal',question_deadline=least(question_deadline,clock_timestamp()) where id=r.id;
  elsif p_action='teacher.leaderboard' then
   if r.phase<>'reveal' then raise exception 'invalid_phase'; end if;
   update public.hos_rooms set phase='leaderboard' where id=r.id;
  elsif p_action='teacher.next' then
   if r.phase='reveal' and r.current_index+1<total and (r.settings->'leaderboard_after') @> to_jsonb(r.current_index+1) then
    update public.hos_rooms set phase='leaderboard' where id=r.id;
   elsif r.phase in ('reveal','leaderboard') and r.current_index+1<total then
    perform hos_private.open_question(r.id,r.current_index+1);
   elsif r.phase in ('reveal','leaderboard') then
    update public.hos_rooms set phase='finished',finished_at=now() where id=r.id;
   else raise exception 'invalid_phase'; end if;
  elsif p_action='teacher.finish' then
   update public.hos_rooms set phase='finished',finished_at=now(),question_deadline=least(question_deadline,clock_timestamp()) where id=r.id;
  elsif p_action in ('teacher.kick','teacher.rename') then
   begin v_id:=(p_payload->>'player_id')::uuid; exception when others then raise exception 'invalid_request'; end;
   select * into p from public.hos_players where id=v_id and room_id=r.id and removed_at is null;
   if not found then raise exception 'invalid_request'; end if;
   if p_action='teacher.kick' then update public.hos_players set removed_at=now() where id=p.id;
   else
    select count(*)+1 into n from public.hos_players where room_id=r.id;
    loop
     exit when not exists(select 1 from public.hos_players where room_id=r.id and removed_at is null and lower(nickname)=lower('שחקנית '||n));
     n:=n+1;
    end loop;
    update public.hos_players set nickname='שחקנית '||n where id=p.id;
   end if;
  end if;
  update public.hos_rooms set step=step+1 where id=r.id;
  if p_action not in ('teacher.settings','teacher.rename') then perform hos_private.emit(r.topic); end if;
  perform hos_private.emit(r.staff_topic);
  return hos_private.teacher_state(r.id);

 elsif p_action='admin.questions' then
  return jsonb_build_object('products',to_jsonb(hos_private.product_keys()),'questions',coalesce((select jsonb_agg(to_jsonb(src)||jsonb_build_object('problem',hos_private.question_problem(src)) order by src.sort_order,src.created_at,src.id) from public.hos_questions src),'[]'));

 elsif p_action='admin.save' then
  begin
   bank:=jsonb_populate_record(null::public.hos_questions,p_payload->'question');
  exception when others then raise exception 'invalid_question'; end;
  if bank.product_key is null or not (bank.product_key = any(hos_private.product_keys())) then raise exception 'invalid_question'; end if;
  bank.status:=coalesce(bank.status,'draft');bank.prompt:=coalesce(bank.prompt,'');bank.explanation:=coalesce(bank.explanation,'');
  bank.options:=coalesce(bank.options,'["","","",""]');bank.sort_order:=coalesce(bank.sort_order,0);bank.test_only:=coalesce(bank.test_only,false);
  if jsonb_typeof(bank.options)<>'array' or jsonb_array_length(bank.options)<>4 then raise exception 'invalid_question'; end if;
  -- Validation before activation: an incomplete question can only be a draft.
  problem:=hos_private.question_problem(bank);
  if bank.status='active' and problem is not null then raise exception 'invalid_question'; end if;
  if bank.id is null then
   insert into public.hos_questions(product_key,prompt,options,correct,explanation,time_limit,sort_order,status,test_only,updated_by)
   values(bank.product_key,bank.prompt,bank.options,bank.correct,bank.explanation,bank.time_limit,bank.sort_order,bank.status,bank.test_only,p_actor) returning * into bank;
  else
   update public.hos_questions set product_key=bank.product_key,prompt=bank.prompt,options=bank.options,correct=bank.correct,explanation=bank.explanation,
    time_limit=bank.time_limit,sort_order=bank.sort_order,status=bank.status,test_only=bank.test_only,updated_by=p_actor,updated_at=now() where id=bank.id returning * into bank;
   if not found then raise exception 'invalid_request'; end if;
  end if;
  return to_jsonb(bank)||jsonb_build_object('problem',hos_private.question_problem(bank));

 elsif p_action='admin.delete' then
  begin v_id:=(p_payload->>'id')::uuid; exception when others then raise exception 'invalid_request'; end;
  delete from public.hos_questions where id=v_id;
  return jsonb_build_object('deleted',found);

 elsif p_action='display.state' then
  if p_token is null or p_token!~'^[0-9a-f]{48}$' then raise exception 'invalid_token'; end if;
  select * into r from public.hos_rooms where display_key=p_token;
  if not found or r.created_at<now()-interval '24 hours' then raise exception 'invalid_token'; end if;
  -- The lobby screen shows who joined (nicknames only, already public in class).
  return hos_private.public_state(r.id)||jsonb_build_object('topic',r.staff_topic,'names',case when r.phase='lobby' then coalesce((select jsonb_agg(nickname order by created_at) from (select nickname,created_at from public.hos_players where room_id=r.id and removed_at is null order by created_at limit 80) x),'[]') else '[]' end);

 elsif p_action='participant.join' then
  if p_token is null or p_token!~'^[0-9a-f]{64}$' then raise exception 'invalid_token'; end if;
  select * into p from public.hos_players where token_hash=hos_private.hash(p_token);
  if found then
   if p.removed_at is not null then raise exception 'removed'; end if;
   select * into r from public.hos_rooms where id=p.room_id;
   if r.code<>(p_payload->>'code') then raise exception 'invalid_token'; end if;
   if r.expires_at<=now() then raise exception 'room_closed'; end if;
   return hos_private.player_state(p.id); -- Refresh/rejoin keeps identity and score.
  end if;
  select * into r from public.hos_rooms where code=(p_payload->>'code') and expires_at>now() and phase<>'finished' order by created_at desc limit 1;
  if not found then raise exception 'room_unavailable'; end if;
  if (select count(*) from public.hos_players where room_id=r.id)>=200 then raise exception 'room_full'; end if;
  begin
   insert into public.hos_players(room_id,token_hash,nickname) values(r.id,hos_private.hash(p_token),p_payload->>'nickname') returning * into p;
  exception when unique_violation then raise exception 'nickname_taken'; end;
  perform hos_private.emit(r.staff_topic);
  return hos_private.player_state(p.id);

 elsif p_action in ('participant.state','participant.answer') then
  if p_token is null or p_token!~'^[0-9a-f]{64}$' then raise exception 'invalid_token'; end if;
  select * into p from public.hos_players where token_hash=hos_private.hash(p_token);
  if not found then raise exception 'invalid_token'; end if;
  if p.removed_at is not null then raise exception 'removed'; end if;
  if p_action='participant.state' then
   update public.hos_players set last_seen=now() where id=p.id;
   return hos_private.player_state(p.id);
  end if;
  begin v_pos:=(p_payload->>'position')::integer;v_choice:=(p_payload->>'choice')::integer; exception when others then raise exception 'invalid_request'; end;
  if v_pos is null or v_choice is null or v_choice not between 0 and 3 then raise exception 'invalid_request'; end if;
  -- Shared lock: answers run in parallel but serialise against teacher.close.
  select * into r from public.hos_rooms where id=p.room_id for share;
  now_ts:=clock_timestamp();
  select * into a from public.hos_answers where room_id=r.id and player_id=p.id and position=v_pos;
  if found then
   -- Idempotent: the first accepted answer stands; nothing is re-scored.
   return hos_private.player_state(p.id)||jsonb_build_object('result',case when a.choice=v_choice then 'accepted' else 'already_answered' end);
  end if;
  if r.phase<>'question' or r.current_index<>v_pos or now_ts>r.question_deadline or r.expires_at<=now() then raise exception 'round_closed'; end if;
  select * into q from public.hos_room_questions where room_id=r.id and position=v_pos;
  elapsed:=greatest(0,floor(extract(epoch from (now_ts-r.question_started_at))*1000))::integer;
  limit_ms:=greatest(1,floor(extract(epoch from (r.question_deadline-r.question_started_at))*1000))::integer;
  insert into public.hos_answers(room_id,player_id,position,choice,answered_at,elapsed_ms,is_correct,points)
  values(r.id,p.id,v_pos,v_choice,now_ts,elapsed,v_choice=q.correct,
   case when v_choice=q.correct then (r.settings->>'points_correct')::integer+round((r.settings->>'speed_bonus')::integer*greatest(0,1-elapsed::numeric/limit_ms))::integer else 0 end)
  on conflict do nothing;
  update public.hos_players set last_seen=now() where id=p.id;
  perform hos_private.emit(r.staff_topic);
  return hos_private.player_state(p.id)||jsonb_build_object('result','accepted');
 end if;
 raise exception 'invalid_request';
end $$;

-- Retention: identical to Inspiration's 30-day policy. Rooms, nicknames,
-- answers and tokens are deleted 30 days after the room was opened.
create function hos_private.cleanup() returns integer
language plpgsql set search_path='' as $$
declare n integer; begin
 delete from public.hos_rooms where created_at<now()-interval '30 days';
 get diagnostics n=row_count;
 delete from hos_private.rate_limits where window_start<now()-interval '1 day';
 return n;
end $$;

revoke all on all functions in schema hos_private from public,anon,authenticated;
grant execute on all functions in schema hos_private to service_role;
revoke all on function public.hos_rpc(text,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.hos_rpc(text,uuid,text,jsonb) to service_role;
revoke all on function public.hos_rate_limit(text,integer) from public,anon,authenticated;
grant execute on function public.hos_rate_limit(text,integer) to service_role;

do $$ begin
 perform cron.schedule('hit-or-skip-retention','35 2 * * *','select hos_private.cleanup()');
exception when others then raise notice 'pg_cron unavailable: schedule hos_private.cleanup() manually';
end $$;
