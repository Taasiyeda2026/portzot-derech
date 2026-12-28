import { createClient } from 'npm:@supabase/supabase-js@2.118.0';
const client=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
const origins=['https://portzot-derech.org','https://www.portzot-derech.org','https://taasiyeda2026.github.io'];
const conflictActions=new Set(['teacher.demo','teacher.me','teacher.create','teacher.state','teacher.control','player.join','player.state']);
const actions=new Set(['teacher.create','teacher.state','teacher.control','team.state','team.card','team.hide']);
const errors=new Set(['forbidden','invalid_request','invalid_phase','room_unavailable','stale','rate_limited','cards_pending','room_closed','room_full','not_ready']);
async function limit(key:string,n:number){
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('dessert:'+key));
 const hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
 const {data,error}=await client.rpc('hos_rate_limit',{p_key:hash,p_limit:n});
 if(error||!data)throw Error('rate_limited');
}
Deno.serve(async req=>{
 const origin=req.headers.get('origin')||'';
 const headers={'Cache-Control':'no-store, private','Content-Type':'application/json','Vary':'Origin','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Access-Control-Allow-Headers':'authorization, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS',...(origins.includes(origin)?{'Access-Control-Allow-Origin':origin}:{})};
 const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers});
 try{
 if(!origins.includes(origin))return reply({error:'forbidden'},403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST'||!req.headers.get('content-type')?.startsWith('application/json'))return reply({error:'invalid_request'},400);
 const reader=req.body?.getReader();if(!reader)return reply({error:'invalid_request'},400);
 let count=0;const chunks=[];try{while(true){const {done,value}=await reader.read();if(done)break;count+=value.length;if(count>8192){await reader.cancel();return reply({error:'invalid_request'},400)}chunks.push(value)}}finally{reader.releaseLock()}
 const bytes=new Uint8Array(count);let off=0;for(const c of chunks){bytes.set(c,off);off+=c.length}
 let body;try{body=JSON.parse(new TextDecoder().decode(bytes))}catch{return reply({error:'invalid_request'},400)}
 const {action,payload,token}=body||{};
 if((!actions.has(action)&&!conflictActions.has(action))||!payload||typeof payload!=='object'||Array.isArray(payload))return reply({error:'invalid_request'},400);
 let actor=null;
 if(action.startsWith('teacher.')){
  const bearer=/^Bearer ([^\s]+)$/i.exec(req.headers.get('authorization')||'');
  if(!bearer)return reply({error:'unauthorized'},401);
  const {data,error}=await client.auth.getUser(bearer[1]);
  if(error||!data?.user?.id)return reply({error:'unauthorized'},401);
  actor=data.user.id;await limit('staff:'+actor,600);
 }else{
  if(typeof token!=='string'||!/^[0-9a-f]{64}$/.test(token))return reply({error:'forbidden'},403);
  await limit('ip:'+(req.headers.get('cf-connecting-ip')||req.headers.get('x-forwarded-for')||'unknown'),3000);
  await limit('token:'+token,120);
 }
 if(action==='teacher.me'||action==='teacher.demo'){
  const {data:staff,error:staffError}=await client.from('users').select('role').eq('auth_user_id',actor).eq('is_active',true).maybeSingle();
  if(staffError||!staff)return reply({error:'forbidden'},403);
  const isAdmin=staff.role==='admin';
  if(action==='teacher.me')return reply({ok:true,is_admin:isAdmin});
  if(!isAdmin)return reply({error:'forbidden'},403);
  const shuffle=(a:number[])=>{for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;};
  const players=shuffle([1,2,3,4,5,6,7,8]);const assignments=[];
  for(let i=0;i<2;i++){const cards=shuffle(shuffle([1,2,3,4,5]).slice(0,4));for(let j=0;j<4;j++)assignments.push({id:players[i*4+j],team:i+1,card:cards[j]});}
  return reply({players:assignments.sort((a,b)=>a.id-b.id)});
 }
 const conflict=conflictActions.has(action)&&(payload.mode==='conflict'||action==='teacher.me'||action.startsWith('player.'));
 const clean=conflict?{room:payload.room,code:payload.code,expected:payload.expected,command:payload.command,revision:payload.revision}:action==='teacher.create'?{sizes:payload.sizes,lang:payload.lang}:{room:payload.room,...(action==='teacher.control'?{command:payload.command,revision:payload.revision,lang:payload.lang}:action==='team.hide'?{pos:payload.pos}:{})};
 const {data,error}=await client.rpc(conflict?'conflict_rpc':'dessert_rpc',{p_action:action,p_actor:actor,p_token:actor?null:token,p_payload:clean});
 if(error){const code=errors.has(error.message)?error.message:'server_error';return reply({error:code},code==='forbidden'?403:code==='rate_limited'?429:code==='server_error'?503:409)}
 return reply(data);
 }catch(e){return reply({error:e instanceof Error&&e.message==='rate_limited'?'rate_limited':'server_error'},e instanceof Error&&e.message==='rate_limited'?429:503)}
});
