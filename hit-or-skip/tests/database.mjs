// Real PostgreSQL (PGlite) running the production migration. Only Supabase
// platform pieces that do not exist outside Supabase are stubbed (auth.users,
// public.users from the dashboard, realtime.send, pg_cron).
import { PGlite } from '@electric-sql/pglite';
import { readFile, readdir } from 'node:fs/promises';
export const TEACHER_A = '11111111-1111-4111-8111-111111111111';
export const TEACHER_B = '22222222-2222-4222-8222-222222222222';
export const ADMIN = '33333333-3333-4333-8333-333333333333';
export const DISABLED = '44444444-4444-4444-8444-444444444444';
export const STRANGER = '55555555-5555-4555-8555-555555555555';
export const TOKENS = { a: TEACHER_A, b: TEACHER_B, admin: ADMIN, disabled: DISABLED, stranger: STRANGER };
export async function database() {
 const db = new PGlite();
 await db.exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth; create schema extensions; create schema realtime; create schema cron;
  create table auth.users(id uuid primary key);
  create table public.users(auth_user_id uuid,full_name text,name text,role text,is_active boolean);
  create function extensions.gen_random_bytes(n int) returns bytea language sql as $$select substring(decode(repeat(md5(random()::text||clock_timestamp()::text),ceil(n/16.0)::int),'hex') from 1 for n)$$;
  create table realtime.sent(topic text, at timestamptz default clock_timestamp());
  create function realtime.send(jsonb,text,text,boolean) returns void language sql as $$insert into realtime.sent(topic) values($3)$$;
  create table cron.jobs(name text,schedule text,command text);
  create function cron.schedule(text,text,text) returns bigint language sql as $$insert into cron.jobs values($1,$2,$3);select 1::bigint$$;
  insert into auth.users values('${TEACHER_A}'),('${TEACHER_B}'),('${ADMIN}'),('${DISABLED}'),('${STRANGER}');
  insert into public.users values('${TEACHER_A}','מדריכת בדיקה א','א','instructor',true),('${TEACHER_B}','מדריכת בדיקה ב','ב','employee',true),
   ('${ADMIN}','אדמין בדיקה','אדמין','admin',true),('${DISABLED}','מושבתת','מושבתת','instructor',false);
 `);
 // Every HIT or SKIP migration, in order, exactly as applied in production.
 const dir = new URL('../../supabase/migrations/', import.meta.url);
 for (const name of (await readdir(dir)).filter(n => /_hit_or_skip/.test(n)).sort()) await db.exec(await readFile(new URL(name, dir), 'utf8'));
 const rpc = async (action, actor = null, token = null, payload = {}) =>
  (await db.query('select public.hos_rpc($1,$2,$3,$4) as value', [action, actor, token, JSON.stringify(payload)])).rows[0].value;
 return { db, rpc };
}
export const randomToken = (bytes = 32) => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), b => b.toString(16).padStart(2, '0')).join('');
// Test questions (prompts marked TEST ONLY) live only in the throwaway
// in-memory test database. Not official content; never loaded outside tests.
export const PRODUCTS = ['stanley','raincoat','rhode','starface','bangs','shoes','waze','kitchen','headphones','noodles','food','airtag'];
export function testQuestion(i, extra = {}) {
 return { product_key: PRODUCTS[i % PRODUCTS.length], prompt: `TEST ONLY — שאלת בדיקה ${i + 1}`, options: ['תשובה א', 'תשובה ב', 'תשובה ג', 'תשובה ד'],
  correct: i % 4, explanation: `TEST ONLY — הסבר לשאלה ${i + 1}`, sort_order: i, status: 'active', test_only: false, ...extra };
}
export async function seed(rpc, count = 12, extra = {}) {
 const saved = [];
 for (let i = 0; i < count; i++) saved.push(await rpc('admin.save', ADMIN, null, { question: testQuestion(i, extra) }));
 return saved;
}
// Simulates time passing on the server clock by moving the open round back.
export async function age(db, roomId, seconds) {
 await db.query(`update public.hos_rooms set question_started_at=question_started_at-make_interval(secs=>$2::double precision),question_deadline=question_deadline-make_interval(secs=>$2::double precision) where id=$1`, [roomId, seconds]);
}
