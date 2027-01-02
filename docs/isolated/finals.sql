-- Invoked only after research_group_workspace checks course, activity, archive and session.
create table if not exists central_poster_private.journey_finals (
 poster uuid references central_poster_private.research_groups(poster_id),
 revision bigint not null, request_id uuid not null, snapshot jsonb not null,
 checksum text not null, pdf bytea not null, created_at timestamptz not null default now(),
 primary key(poster,revision), unique(poster,request_id)
);
alter table central_poster_private.journey_finals enable row level security;
revoke all on central_poster_private.journey_finals from public,anon,authenticated;

create or replace function central_poster_private.journey_export(pid uuid,p jsonb)
returns jsonb language plpgsql set search_path=pg_catalog,central_poster_private as $$
declare g research_groups; j jsonb; f journey_finals; bytes bytea; fields jsonb:=p->'fields';
  visual jsonb; brand jsonb; limits int[]; token uuid; src jsonb;
begin
 select * into strict g from research_groups where poster_id=pid and program='portzot-derech' for update;
 j:=journey_state(pid);
 if j is null then return '{"error":"locked"}'; end if;
 select * into f from journey_finals where poster=pid order by revision desc limit 1;
 if p->>'mode'='read' then
   if f.poster is null or j->>'currentFinal' is distinct from 'true' then return '{"error":"stale"}'; end if;
   return jsonb_build_object('pdf',encode(f.pdf,'base64'),'checksum',f.checksum);
 end if;
 if coalesce(p->>'requestId','') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then return '{"error":"invalid"}'; end if;
 token:=(p->>'requestId')::uuid;
 if f.request_id=token and f.checksum=p->>'checksum' then return jsonb_build_object('checksum',f.checksum,'revision',f.revision); end if;
 if f.poster is not null then return '{"error":"locked"}'; end if;
 if g.version::text is distinct from p->>'version' or j#>>'{drafts,13,version}' is distinct from p->>'draftVersion'
 then return '{"error":"conflict"}'; end if;
 visual:=j#>'{drafts,9,data}';brand:=j#>'{drafts,13,data}';
 if not coalesce((j->>'meeting')::int>=11 and j->>'visual'='true' and visual->>'route' in ('physical','website','app')
   and brand->>'logo'<>'' and brand->>'slogan'<>'' and j->>'received' is not null
   and p->>'opened'='yes' and p->>'locale' in ('he','ar'),false) then return '{"error":"incomplete"}'; end if;
 if jsonb_typeof(fields) is distinct from 'array' then return '{"error":"invalid"}'; end if;
 limits:=case when visual->>'route'='app' then array[25,80,30,50,70,120,75,90,45,45,45,120,45,45,45,120,45,45,45,90,90,90,60]
 else array[20,80,30,50,75,130,75,90,42,42,42,110,42,42,42,130,42,42,42,110,110,110,60] end;
 if jsonb_array_length(fields)<>23 or exists(select from jsonb_array_elements(fields) with ordinality a(v,i)
  where jsonb_typeof(v)<>'string' or btrim(v#>>'{}')='' or length(v#>>'{}')>limits[i])
  or fields->>0 is distinct from g.portzot_card->>'product_name' or fields->>22 is distinct from brand->>'slogan'
  or fields->>4=fields->>15 or exists(select from generate_series(1,3) i where
   j->'drafts'->'8'->'data'->>('status'||i) is distinct from 'done')
  or not exists(select from generate_series(1,2) i where j->'drafts'->'11'->'data'->>('state'||i)='done'
    and btrim(j->'drafts'->'11'->'data'->>('change'||i))<>'')
 then return '{"error":"incomplete"}'; end if;
 if coalesce(length(p->>'pdf'),0) not between 1024 and 16000000 then return '{"error":"pdf"}'; end if;
 begin bytes:=decode(p->>'pdf','base64'); exception when data_exception then return '{"error":"pdf"}'; end;
 if substring(bytes from 1 for 5)<>convert_to('%PDF-','UTF8')
  or position(convert_to('%%EOF','UTF8') in substring(bytes from length(bytes)-32))=0
  or position(convert_to('/Type /Page','UTF8') in bytes)=0
  or position(convert_to('startxref','UTF8') in bytes)=0
  or encode(sha256(bytes),'hex') is distinct from p->>'checksum' then return '{"error":"pdf"}'; end if;
 src:=jsonb_build_object('fields',fields,'locale',p->>'locale','members',g.members,'card',g.portzot_card,
   'draftVersion',p->'draftVersion','sources',(j->'drafts')-'14','route',visual->>'route','feedback',j->'received');
 insert into journey_finals(poster,revision,request_id,snapshot,checksum,pdf) values(pid,g.version,token,src,p->>'checksum',bytes);
 update research_groups set version=version+1 where poster_id=pid;
 return jsonb_build_object('checksum',p->>'checksum','revision',g.version);
end $$;
revoke all on function central_poster_private.journey_export(uuid,jsonb) from public,anon,authenticated;
