import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { readFile, readdir } from 'node:fs/promises';

const owner='11111111-1111-4111-8111-111111111111';
const other='22222222-2222-4222-8222-222222222222';
const plans=[[1,2,3],[4,5,6],[7,2,8],[1,4,10],[3,9,11],[5,12,4],[7,11,6],[10,8,9],[1,12,8]];
const interests=[[1,2,3,4],[3,6,8,7],[2,7,4,6],[1,5,7,4],[3,4,1,2],[2,7,6,4],[1,5,4,7],[3,4,1,2],[3,6,8,7]];
const token=i=>i.toString(16).padStart(64,'0');
export async function database(){
 const db=new PGlite();
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create schema extensions;
 create table public.users(auth_user_id uuid,role text,is_active boolean);
 insert into public.users values('${owner}','instructor',true),('${other}','instructor',true);
 create function extensions.gen_random_bytes(n int) returns bytea language sql as $$select substring(decode(repeat(md5(random()::text||clock_timestamp()::text),ceil(n/16.0)::int),'hex') from 1 for n)$$;`);
 const dir=new URL('../../supabase/migrations/',import.meta.url);
 const migrations=(await readdir(dir)).filter(x=>/_conflict_/.test(x)).sort();
 for(const name of migrations)await db.exec(await readFile(new URL(name,dir),'utf8'));
 const rpc=async(action,actor=null,t=null,p={})=>(await db.query('select public.conflict_rpc($1,$2,$3,$4) as value',[action,actor,t,JSON.stringify(p)])).rows[0].value;
 return {db,rpc};
}
test('real PostgreSQL migration: allocation for all 35 class sizes, secrecy, stable shuffled plans, reset and close',async()=>{
 const {db,rpc}=await database();
 try{
  const orders=new Set();
  for(let n=1;n<=35;n++){
   // Test fixtures only; keep the test below the room creation rate limit.
   await db.exec('delete from public.conflict_rooms');
   let r=await rpc('teacher.create',owner,null,{expected:n});
   const act=command=>rpc('teacher.control',owner,null,{room:r.room,revision:r.revision,command});
   for(let i=1;i<=n;i++){const s=await rpc('player.join',null,token(i),{code:r.code});assert.equal(s.stage,-1);assert.equal(s.card,undefined);assert.equal(s.desserts,undefined);}
   r=await rpc('teacher.state',owner,null,{room:r.room});
   assert.equal(r.joined,n);
   r=await act('activate');
   const count=n===5?2:Math.max(1,Math.floor(n/3));assert.equal(r.teams.length,count);
   assert.equal(r.teams.reduce((a,t)=>a+t.size,0),n);
   const keys=r.teams.map(t=>t.desserts.join(','));
   assert.equal(new Set(keys.slice(0,9)).size,Math.min(count,9));
   if(count>9)assert.notEqual(keys[8],keys[9]);
   const assigned=Array.from({length:count},()=>[]);
   for(let i=1;i<=n;i++){
    const s=await rpc('player.state',null,token(i),{room:r.room});
    assert.ok(s.card>=1&&s.card<=8);assert.equal(s.cards,undefined);assert.equal(s.teams,undefined);assert.deepEqual(s.desserts,r.teams.find(t=>t.id===s.team).desserts);
    assigned[s.team-1].push(s.card);
   }
   for(const [i,t] of r.teams.entries()){
    assert.ok(t.size>=1&&t.size<=4);
    const idx=plans.findIndex(x=>x.join(',')===keys[i]);assert.ok(idx>=0);
    assert.equal(new Set(assigned[i]).size,t.size);
    if(t.size>1)assert.deepEqual([...assigned[i]].sort(),interests[idx].slice(0,t.size).sort());
    else assert.ok(interests[idx].includes(assigned[i][0]));
   }
   const refresh=await rpc('teacher.state',owner,null,{room:r.room});assert.deepEqual(refresh.teams,r.teams);
   await assert.rejects(()=>rpc('teacher.state',other,null,{room:r.room}),/forbidden/);
   if(n>=27)orders.add(keys.join('|'));
   r=await act('reset');assert.equal(r.stage,-1);assert.equal(r.joined,n);
   {const hidden=await rpc('player.state',null,token(1),{room:r.room});assert.equal(hidden.card,undefined);assert.equal(hidden.desserts,undefined);}
   r=await act('activate');assert.equal(r.joined,n);
   r=await act('close');assert.equal(r.stage,7);
   {const hidden=await rpc('player.state',null,token(1),{room:r.room});assert.equal(hidden.card,undefined);assert.equal(hidden.desserts,undefined);}
  }
  assert.ok(orders.size>1,'plan order must vary');
  for(const role of ['anon','authenticated']){
   await db.exec('set role '+role);
   await assert.rejects(()=>db.query('select * from public.conflict_players'),/permission denied/);
   await db.exec('reset role');
  }
 }finally{await db.close();}
});

test('browser integration: teacher distributes cards, students reveal only their own, refresh and reset',async()=>{
 const {default:puppeteer}=await import('puppeteer');
 const {createServer}=await import('node:http');
 const {resolve,extname}=await import('node:path');
 const {fileURLToPath}=await import('node:url');
 const {db,rpc}=await database();
 const root=resolve(fileURLToPath(new URL('../..',import.meta.url)));
 const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml'};
 let origin;
 const server=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,origin);
   if(url.pathname==='/inspiration/common.js'){
    res.setHeader('Content-Type',types['.js']);
    return res.end('export const SUPABASE_URL=location.origin,PUBLISHABLE_KEY="test";export async function dashboardLogin(){sessionStorage.setItem("inspiration-teacher-access","test")};');
   }
   if(url.pathname==='/functions/v1/dessert-challenge'){
    let body='';for await(const chunk of req)body+=chunk;
    const {action,payload,token}=JSON.parse(body);
    const actor=action.startsWith('teacher.')&&req.headers.authorization==='Bearer test'?owner:null;
    try{const data=await rpc(action,actor,token,payload);res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(data))}
    catch(e){res.statusCode=409;return res.end(JSON.stringify({error:e.message}))}
   }
   const name=resolve(root,'.'+decodeURIComponent(url.pathname)+(url.pathname.endsWith('/')?'index.html':''));
   if(!name.startsWith(root+'/'))throw Error('invalid path');
   res.setHeader('Content-Type',types[extname(name)]||'application/octet-stream');
   res.end(await readFile(name));
  }catch{res.statusCode=404;res.end('not found')}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 origin='http://127.0.0.1:'+server.address().port;
 let browser;
 const errors=[];
 try{
  browser=await puppeteer.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  async function page(staff=false){
   const ctx=await browser.createBrowserContext();const p=await ctx.newPage();
   await p.setViewport(staff?{width:1366,height:768}:{width:390,height:844,isMobile:true,hasTouch:true});
   p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
   if(staff)await p.evaluateOnNewDocument(()=>sessionStorage.setItem('inspiration-teacher-access','test'));
   return p;
  }
  const teacher=await page(true);await teacher.goto(origin+'/dessert-challenge/');await teacher.waitForSelector('#count');
  await teacher.$eval('#count',el=>{el.value=2;el.dispatchEvent(new Event('input',{bubbles:true}))});
  await teacher.click('[data-act=create]');
  await teacher.waitForSelector('#qr');
  const invite=await teacher.$eval('a[target="_blank"]',a=>a.href);
  const a=await page(),b=await page();
  await Promise.all([a.goto(invite),b.goto(invite)]);
  await teacher.waitForSelector('[data-act=activate]:not([disabled])');
  await teacher.click('[data-act=activate]');await teacher.waitForSelector('.team-desserts');
  assert.equal(await teacher.$$eval('.team-desserts img',els=>els.length),3);
  const teacherDesserts=await teacher.$$eval('.team-desserts img',els=>els.map(x=>x.getAttribute('src')));
  await teacher.click('.team-desserts [data-dessert-index="2"]');await teacher.waitForSelector('.dessert-dialog[open]');
  assert.equal(await teacher.$eval('.dessert-large',img=>img.getAttribute('src')),teacherDesserts[2]);
  await teacher.click('.dessert-dialog .dessert-close');await teacher.waitForFunction(()=>!document.querySelector('.dessert-dialog').open);
  const [pa,pb]=await Promise.all([a,b].map(async p=>{
   await p.waitForSelector('.secret-card');
   await p.waitForSelector('.student-desserts');
   assert.deepEqual(await p.$$eval('.student-desserts img',els=>els.map(x=>x.getAttribute('src'))),teacherDesserts);
   assert.equal(await p.$$eval('.student-desserts button[data-dessert-index]',els=>els.length),3);
   assert.equal(await p.$('.student-desserts a'),null);
   const before=p.url();
   await p.click('.student-desserts [data-dessert-index="0"]');
   await p.waitForSelector('.dessert-dialog[open] .dessert-large');
   assert.equal(p.url(),before);
   assert.equal(await p.$eval('.dessert-large',img=>img.getAttribute('src')),teacherDesserts[0]);
   assert.equal(await p.$('.interest-art'),null);
   await p.click('.dessert-dialog [data-view=next]');
   assert.equal(await p.$eval('.dessert-large',img=>img.getAttribute('src')),teacherDesserts[1]);
   await p.click('.dessert-dialog [data-view=zoom]');
   assert.equal(await p.$eval('.dessert-image-scroll',el=>el.classList.contains('is-zoomed')),true);
   await p.click('.dessert-dialog [data-view=zoom]');
   await p.evaluate(()=>{
    const image=document.querySelector('.dessert-large');
    image.dispatchEvent(new TouchEvent('touchstart',{bubbles:true,touches:[new Touch({identifier:1,target:image,clientX:60,clientY:100})]}));
    image.dispatchEvent(new TouchEvent('touchend',{bubbles:true,changedTouches:[new Touch({identifier:1,target:image,clientX:180,clientY:100})]}));
   });
   assert.equal(await p.$eval('.dessert-large',img=>img.getAttribute('src')),teacherDesserts[2]);
   await p.click('.dessert-dialog .dessert-modal-footer [data-view=close]');
   await p.waitForFunction(()=>!document.querySelector('.dessert-dialog').open);
   assert.equal(p.url(),before);
   assert.equal(await p.$eval('.secret-card',el=>el.getAttribute('aria-expanded')),'false');
   assert.equal(await p.$('.interest-art'),null);
   assert.equal(await p.$eval('.secret-card',el=>el.getAttribute('aria-expanded')),'false');
   await p.click('.secret-card');await p.waitForSelector('.interest-card');
   const assigned=await p.$eval('.interest-art',img=>img.getAttribute('src'));
   assert.match(assigned,/^interest\/interest_0[1-8]\.webp$/);
   await p.waitForFunction(()=>{const img=document.querySelector('.interest-art');return img&&img.complete});
   assert.ok(await p.evaluate(()=>!document.querySelector('.interest-art').hidden||!document.querySelector('.interest-copy').hidden));
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
   await p.click('.secret-card');assert.equal(await p.$('.interest-art'),null);
   await p.reload();await p.waitForSelector('.secret-card');
   assert.deepEqual(await p.$$eval('.student-desserts img',els=>els.map(x=>x.getAttribute('src'))),teacherDesserts);
   assert.equal(await p.$('.interest-art'),null);
   await p.click('.secret-card');await p.waitForSelector('.interest-art');
   assert.equal(await p.$eval('.interest-art',img=>img.getAttribute('src')),assigned);
   await p.click('#lang');await p.waitForFunction(()=>document.documentElement.lang==='ar');
   assert.equal(await p.$('.interest-art'),null);await p.waitForSelector('.interest-copy');
   return assigned;
  }));
  assert.notEqual(pa,pb);
  await teacher.waitForSelector('.game-dashboard [data-game-clock]');
  await teacher.click('[data-act=timer_pause]');await teacher.waitForSelector('[data-act=timer_start]');
  await teacher.click('[data-act=stage_1]');await teacher.waitForFunction(()=>document.querySelector('.game-stages [aria-current="step"]').textContent.includes('משא ומתן'));
  await teacher.click('.game-dashboard > [data-act=twist]');
  await Promise.all([a,b].map(p=>p.waitForSelector('.twist-dialog[open]')));
  for(const p of [a,b]){
   assert.ok(await p.$eval('.twist-dialog',el=>el.textContent.includes('25%')));
   assert.ok(await p.$eval('.twist-dialog [data-game-clock]',el=>/^05:|^06:/.test(el.textContent)));
   await p.click('[data-twist-dismiss]');await p.waitForFunction(()=>!document.querySelector('.twist-dialog').open);
   assert.ok(await p.$('.participant-screen .twist-reminder'));
  }
  await a.reload();await a.waitForSelector('.student-desserts');assert.equal(await a.$('.twist-dialog[open]'),null);assert.ok(await a.$('.twist-reminder'));
  await a.click('.student-desserts [data-dessert-index="0"]');await a.waitForSelector('.dessert-dialog[open]');
  await teacher.click('[data-act=reset]');await teacher.waitForSelector('[data-act=activate]:not([disabled])');
  await a.waitForFunction(()=>!document.querySelector('.secret-card')&&!document.querySelector('.student-desserts')&&!document.querySelector('.dessert-dialog').open);
  await teacher.click('[data-act=activate]');await teacher.waitForSelector('.team-desserts');
  await a.waitForSelector('.secret-card');await a.waitForSelector('.student-desserts');assert.equal(await a.$eval('.secret-card',el=>el.getAttribute('aria-expanded')),'false');
  await teacher.click('[data-act=close]');await teacher.waitForSelector('[data-act=new]');
  await a.waitForFunction(()=>!document.querySelector('.secret-card')&&!document.querySelector('.student-desserts'));
  assert.deepEqual(errors,[]);
 }finally{await browser?.close();await new Promise(r=>server.close(r));await db.close();}
});

test('shared stage timer and twist event persist, never change assignments, teacher only',async()=>{
 const {db,rpc}=await database();
 try{
  let r=await rpc('teacher.create',owner,null,{expected:2});
  await rpc('player.join',null,token(1),{code:r.code});await rpc('player.join',null,token(2),{code:r.code});
  const act=command=>rpc('teacher.control',owner,null,{room:r.room,revision:r.revision,command});
  const player=()=>rpc('player.state',null,token(1),{room:r.room});
  r=await act('activate');assert.equal(r.stage,0);assert.equal(r.running,true);assert.equal(r.remaining,300);
  const original=await player();assert.equal(original.deadline_ms,r.deadline_ms);assert.equal(original.twist_revision,null);
  await assert.rejects(()=>rpc('teacher.control',other,null,{room:r.room,revision:r.revision,command:'twist'}),/forbidden/);
  await assert.rejects(()=>rpc('teacher.control',null,token(1),{room:r.room,revision:r.revision,command:'twist'}),/forbidden/);
  r=await act('timer_pause');assert.equal(r.running,false);assert.equal(r.deadline_ms,null);
  r=await act('timer_reset');assert.equal(r.remaining,300);assert.equal(r.running,false);
  r=await act('stage_1');assert.equal(r.stage,1);assert.equal(r.remaining,480);assert.equal(r.running,false);
  r=await act('timer_start');assert.equal(r.running,true);assert.equal((await player()).deadline_ms,r.deadline_ms);
  r=await act('twist');assert.equal(r.stage,2);assert.equal(r.remaining,360);assert.equal(r.running,true);
  const twist=await player();assert.equal(twist.twist_revision,r.revision);assert.equal(twist.deadline_ms,r.deadline_ms);assert.deepEqual(twist.desserts,original.desserts);assert.equal(twist.card,original.card);
  r=await act('timer_pause');assert.equal(r.twist_revision,twist.twist_revision);
  r=await act('timer_reset');assert.equal(r.twist_revision,twist.twist_revision);
  r=await act('stage_3');assert.equal(r.remaining,360);assert.equal(r.twist_revision,twist.twist_revision);
  r=await act('timer_start');
  await db.query("update public.conflict_rooms set started=clock_timestamp()-interval '10 minutes' where id=$1",[r.room]);
  const expired=await player();assert.equal(expired.remaining,0);assert.equal(expired.running,false);
  r=await act('timer_reset');assert.equal(r.running,false);assert.equal(r.remaining,360);
  r=await act('reset');assert.equal(r.twist_revision,null);assert.equal((await player()).desserts,undefined);
  r=await act('activate');assert.equal(r.twist_revision,null);
  r=await act('close');assert.equal(r.twist_revision,null);assert.equal(r.running,false);
 }finally{await db.close();}
});
