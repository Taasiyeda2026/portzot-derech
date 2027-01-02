-- Append to the setup portion of P0/portzot-boundary.sql (through line 47).
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000102',true);
select pg_temp.check_value('foreign instructor denied', public.research_group_workspace('journey_open',
 '{"program":"portzot-derech","activityId":"portzot-test","meeting":8}')->>'error','denied');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000101',true);
select pg_temp.check_value('open class', public.research_group_workspace('journey_open',
 '{"program":"portzot-derech","activityId":"portzot-test","meeting":8}')->>'meeting','8');
select pg_temp.check_value('repeat', public.research_group_workspace('journey_open',
 '{"program":"portzot-derech","activityId":"portzot-test","meeting":8}')->>'meeting','8');
reset role;
select pg_temp.check_value('idempotent opening',(select count(*)::text from central_poster_private.journey_meetings where activity='portzot-test'),'1');
set local role anon;
select set_config('request.jwt.claim.sub','',true);
select pg_temp.check_value('foreign group rejected',pg_temp.card_request('portzot_stage_save','{"step":8,"version":0,"data":{}}','session','other')->>'error','denied');
select pg_temp.check_value('no GO',pg_temp.card_request('portzot_stage_save','{"step":8,"version":0,"data":{}}')->>'error','locked');
select pg_temp.check_value('old card',pg_temp.card_request('portzot_card_save','{"stage":"decision","step":6,"version":0,"card":{"product_name":"אור","problem":"חושך","audience":"ילדות","solution":"מנורה",
    "product_type":"physical","essential_1":"א","essential_2":"ב","essential_3":"ג","flow_1":"א","flow_2":"ב","flow_3":"ג",
    "flow_4":"ד","friction_fix":"שיפור","input_data":"קלט","processing":"עיבוד","output_data":"פלט",
    "check_problem":true,"check_features":true,"check_flow":true,"check_tech":true,"decision_change":"keep","decision_reason":"מתאים","team_decision":"go"}}')->>'version','1');
select pg_temp.check_value('GO',pg_temp.card_request('portzot_stage_save','{"step":7,"data":{},"version":1}')#>>'{journey,go}','true');
select pg_temp.check_value('no research',pg_temp.card_request('portzot_stage_save','{"step":9,"version":2,"data":{}}')->>'error','locked');
select pg_temp.check_value('partial',pg_temp.card_request('portzot_stage_save','{"step":8,"version":2,"data":{"approved":"yes","question":"Q","status1":"done","action1":"test","source1":"bench","status2":"missing","reason2":"time","status3":"not_done","reason3":"time","findings":"A"}}')#>>'{journey,partial}','true');
select pg_temp.check_value('stale',pg_temp.card_request('portzot_stage_save','{"step":8,"version":2,"data":{}}')->>'error','conflict');
select pg_temp.check_value('bad asset',pg_temp.card_request('portzot_stage_save','{"step":9,"version":3,"data":{"image1":"not-an-asset"}}')->>'error','asset');
select pg_temp.check_value('save visual',pg_temp.card_request('portzot_stage_save','{"step":9,"version":3,"data":{"style":"test"}}')->>'version','4');
select pg_temp.check_value('late entry',pg_temp.card_request('portzot_card_load')#>>'{journey,drafts,9,data,style}','test');
select pg_temp.check_value('future gate',pg_temp.card_request('portzot_stage_save','{"step":12,"version":4,"data":{}}')->>'error','locked');
select 'PASS instructor scope, release, session, GO, research, media scope, reload, conflict, gates';

reset role;
-- Synthetic eligible pair, never publish private prompts or underlying storage references.
update central_poster_private.research_groups set portzot_card=(select portzot_card from central_poster_private.research_groups where activity_row_id='portzot-test' and group_no=1) where activity_row_id='portzot-test' and group_no=2;
insert into central_poster_private.journey_versions(poster,stage,version,payload,source)
select g.poster_id,stage,version_id,body,src from central_poster_private.research_groups g
cross join lateral (select stage,version version_id,payload body,source src from central_poster_private.journey_versions where poster=(select value::uuid from portzot_test where key='group') and stage in (7,8)) v
where g.activity_row_id='portzot-test' and group_no=2;
insert into central_poster_private.journey_versions(poster,stage,version,payload,source)
select poster,9,4+1,jsonb_build_object('plan','yes','quality','yes','style','simple','route','physical','image1',repeat('a',64),'image2',repeat('b',64),'prompt1','private','prompt2','private'),
jsonb_build_object('card',g.portzot_card,'research',v.payload) from central_poster_private.journey_versions v join central_poster_private.research_groups g on poster=g.poster_id where stage=8 and activity_row_id='portzot-test';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000101',true);
select public.research_group_workspace('journey_open','{"program":"portzot-derech","activityId":"portzot-test","meeting":9}')->>'meeting';
select pg_temp.check_value('ring',public.research_group_workspace('journey_assign','{"program":"portzot-derech","activityId":"portzot-test"}')#>>'{groups,0,assigned}','true');
reset role;
select pg_temp.check_value('safe pair',(select count(*)::text from central_poster_private.journey_assignments where activity='portzot-test' and reviewer<>recipient and snapshot::text not like '%private%'),'2');
set local role anon;
select set_config('request.jwt.claim.sub','',true);
select pg_temp.check_value('assigned image',pg_temp.card_request('portzot_review_image',jsonb_build_object('hash',repeat('a',64),'mode','read'))->>'allowed','true');
select pg_temp.check_value('non-snapshot image',pg_temp.card_request('portzot_review_image',jsonb_build_object('hash',repeat('c',64),'mode','read'))->>'allowed','false');
select pg_temp.check_value('read only',pg_temp.card_request('portzot_review_image',jsonb_build_object('hash',repeat('a',64),'mode','write'))->>'allowed','false');
select pg_temp.check_value('reject unfinished',pg_temp.card_request('portzot_stage_save','{"step":10,"version":4,"send":"yes","data":{}}')->>'error','incomplete');
select pg_temp.check_value('deliver',pg_temp.card_request('portzot_stage_save','{"step":10,"version":4,"send":"yes","data":{"rating1":"strength","rating2":"strength","rating3":"strength","rating4":"strength","rating5":"strength","rating6":"strength","strength":"a","gap":"b","suggestion":"c"}}')#>>'{journey,sent}','true');
select pg_temp.check_value('locked after delivery',pg_temp.card_request('portzot_stage_save','{"step":10,"version":5,"data":{}}')->>'error','locked');
select 'PASS synthetic feedback pair, privacy, submission and locking';
rollback;
