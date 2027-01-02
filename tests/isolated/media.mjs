// Run from the shared isolated workspace. PostgreSQL rolls back; bytes live only in a private temp directory.
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {readFile,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {projectMedia} from '../../../poster-prompt-pitch/app/modules/biomimicry/media.js';
const space=process.argv.includes('--spacetech');
const bucket=space?'spacetech-posters':'central-posters';
const origin='https://isolated.invalid',program=space?'spacetech':'portzot-derech';
const folder=await mkdtemp(join(tmpdir(),'media-'));
const pg=spawn('docker',['exec','-i','biomimicry-p0-db','psql','-XqAt','-U','postgres','-d','journey2027','-v','ON_ERROR_STOP=1'],{stdio:['pipe','pipe','inherit']});
const lines=createInterface({input:pg.stdout})[Symbol.asyncIterator]();
async function sql(query){
  pg.stdin.write(query+'\n\\echo RESULT_END\n');
  let last;
  for(;;){
    const row=await lines.next();
    if(row.done)throw Error('PostgreSQL fixture stopped');
    if(row.value==='RESULT_END')return last;
    last=row.value;
  }
}
let handler;
globalThis.Deno={env:{get:key=>({SUPABASE_URL:origin,SUPABASE_ANON_KEY:'fixture',SUPABASE_SERVICE_ROLE_KEY:'local-only',POSTER_ALLOWED_ORIGINS:origin})[key]},serve:fn=>{handler=fn;}};
try{
 if(space)await import('../../../spin-off/supabase/functions/poster-media/index.ts');
 else await import('../../../poster-prompt-pitch/supabase/functions/central-poster-media/index.ts');
 const setup=(await readFile('P0/portzot-boundary.sql','utf8')).split('\n').slice(0,47).join('\n');
 const stages=await readFile(new URL('../../docs/isolated/test.sql',import.meta.url),'utf8');
 if(space)await sql(setup.replaceAll('67861','57651').replaceAll('portzot-derech','spacetech')
   .replace('central_poster_private.posters','poster_private.posters'));
 else await sql(setup+'\n'+stages.split("select pg_temp.check_value('bad asset'")[0]);
 const get=key=>sql("select value from portzot_test where key='"+key+"';");
 const id=await get('group'),session=await get('session'),other=await get('other');
 const client=(group=id,token=session)=>projectMedia({runtime:{url:origin,publishableKey:'fixture'},access:{program,session:token},poster:{id:group}},false);
 const rpc=async(name,params)=>{
   assert.ok(['central_poster','research_group_workspace','spacetech_poster'].includes(name));
   const b=Buffer.from(JSON.stringify(params.p)).toString('base64');
   assert.match(params.p_action,/^[a-z_]+$/);
   return JSON.parse(await sql("reset role;set local role anon;select public."+name+"('"+params.p_action+"',convert_from(decode('"+b+"','base64'),'UTF8')::jsonb);"));
 };
 let accesses=0;
 globalThis.fetch=async(input,opts)=>{
   const url=new URL(input);
   assert.equal(url.origin,origin);
   if(url.pathname==='/functions/v1/central-poster-media')return handler(new Request(url,{...opts,headers:{...opts.headers,origin}}));
   if(url.pathname.startsWith('/rest/v1/rpc/'))return Response.json(await rpc(url.pathname.split('/').pop(),JSON.parse(opts.body)));
   assert.equal(opts.headers.get('authorization'),'Bearer local-only');
   assert.ok(url.pathname.includes('/'+bucket+'/'));
   const match=url.pathname.match(/^\/storage\/v1\/object\/(authenticated\/)?(?:central|spacetech)-posters\/([0-9a-f-]{36})\/([0-9a-f]{64})$/);
   assert.ok(match);accesses++;
   const file=join(folder,match[2]+'-'+match[3]);
   if(opts.method==='POST'){
     assert.ok(!match[1]);await writeFile(file,opts.body,{flag:'wx'});
     await sql("reset role;insert into storage.objects(bucket_id,name) values('"+bucket+"','"+match[2]+"/"+match[3]+"');");
     return new Response(null,{status:201});
   }
   assert.ok(match[1]);
   try{return new Response(await readFile(file),{headers:{'content-type':'image/png'}});}
   catch(e){if(e.code==='ENOENT')return new Response(null,{status:404});throw e;}
 };
 const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
 const file=new Blob([bytes],{type:'image/png'});
 if(space){
   const hash=Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex');
   const call=(method,group=id,token=session)=>handler(new Request(origin+'/functions/v1/poster-media?id='+group+'&image='+hash,{
    method,headers:{origin,'x-poster-session':token,'content-type':'image/png'},body:method==='PUT'?file:undefined}));
   assert.equal((await call('PUT')).status,204);
   assert.equal((await call('PUT')).status,204);
   assert.equal((await call('GET')).status,403);
   const run=(p_action,p={})=>rpc('spacetech_poster',{p_action,p:{id,session,...p}});
   const poster=await run('load');
   const saved=await run('save',{revision:poster.revision,state:{...poster.state,media:{main:hash}}});
   assert.equal(saved.revision,poster.revision+1);
   assert.equal((await run('load')).state.media.main,hash);
   assert.deepEqual(Buffer.from(await (await call('GET')).arrayBuffer()),bytes);
   const before=accesses;
   assert.equal((await call('GET',other)).status,403);
   assert.equal((await call('PUT',other)).status,403);
   assert.equal((await call('GET',id,'0'.repeat(64))).status,403);
   assert.equal(accesses,before);
   await writeFile(join(folder,id+'-'+hash),bytes.subarray(0,24));
   assert.equal((await call('GET')).status,502);
   console.log('PASS SpaceTech session, deduplication, save, reload, readback, cross-group denial and corruption');
 }else{
 const hash=await client().upload(file);
 assert.equal(await client().upload(file),hash);
 const before=accesses;
 await assert.rejects(client().read(hash));
 await assert.rejects(client(other).upload(file));
 assert.equal(accesses,before);
 const save=async(version,data)=>rpc('research_group_workspace',{p_action:'portzot_stage_save',p:{program,id,session,version,step:9,data}});
 assert.equal((await save(3,{image1:hash})).version,4);
 assert.deepEqual(Buffer.from(await (await client().read(hash)).arrayBuffer()),bytes);
 assert.equal((await save(4,{style:'new'})).version,5);
 assert.deepEqual(Buffer.from(await (await client().read(hash)).arrayBuffer()),bytes);
 const reads=accesses;
 await assert.rejects(client(other).read(hash));
 await assert.rejects(client(id,'0'.repeat(64)).read(hash));
 await assert.rejects(client().readReview(hash));
 assert.equal(accesses,reads);
 await writeFile(join(folder,id+'-'+hash),bytes.subarray(0,24));
 await assert.rejects(client().read(hash));
 console.log('PASS authenticated upload, deduplication, persisted revision, exact readback, historical read, cross-group/session denial and corruption');
 }
}finally{
 pg.stdin.end('rollback;\n');
 await rm(folder,{recursive:true,force:true});
}
