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
   for(let i=1;i<=n;i++){const s=await rpc('player.join',null,token(i),{code:r.code});assert.equal(s.stage,-1);assert.equal(s.card,undefined);}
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
    assert.ok(s.card>=1&&s.card<=8);assert.equal(s.cards,undefined);assert.equal(s.teams,undefined);assert.equal(s.desserts,undefined);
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
   assert.equal((await rpc('player.state',null,token(1),{room:r.room})).card,undefined);
   r=await act('activate');assert.equal(r.joined,n);
   r=await act('close');assert.equal(r.stage,7);
   assert.equal((await rpc('player.state',null,token(1),{room:r.room})).card,undefined);
  }
  assert.ok(orders.size>1,'plan order must vary');
  for(const role of ['anon','authenticated']){
   await db.exec('set role '+role);
   await assert.rejects(()=>db.query('select * from public.conflict_players'),/permission denied/);
   await db.exec('reset role');
  }
 }finally{await db.close();}
});
