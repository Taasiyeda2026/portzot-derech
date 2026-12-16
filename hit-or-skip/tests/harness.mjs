import { database, TOKENS } from './database.mjs';
import { createHandler } from '../../supabase/functions/hit-or-skip/handler.mjs';
// The real Edge handler wired to the real migration. The Supabase client is a
// thin adapter: Auth.getUser resolves fixed test bearer names to test users.
export async function harness({ limits } = {}) {
 const { db, rpc } = await database();
 let rateCalls = 0;
 const client = {
  auth: { getUser: async token => ({ data: { user: TOKENS[token] ? { id: TOKENS[token] } : null }, error: TOKENS[token] ? null : { message: 'bad jwt' } }) },
  rpc: async (name, args) => {
   try {
    if (name === 'hos_rpc') return { data: (await db.query('select public.hos_rpc($1,$2,$3,$4) as value', [args.p_action, args.p_actor, args.p_token, JSON.stringify(args.p_payload)])).rows[0].value };
    if (name === 'hos_rate_limit') { rateCalls++; return { data: (await db.query('select public.hos_rate_limit($1,$2) as value', [args.p_key, args.p_limit])).rows[0].value }; }
    return { error: { message: 'invalid_request' } };
   } catch (e) { return { error: { message: e.message } }; }
  },
 };
 const handler = createHandler({ client, allowedOrigins: ['https://portzot-derech.org', 'http://127.0.0.1:4174'], ...(limits ? { limits } : {}) });
 async function call(action, payload = {}, { token = null, staff = null, origin = 'https://portzot-derech.org', raw } = {}) {
  const headers = { Origin: origin, 'Content-Type': 'application/json' };
  if (staff) headers.Authorization = `Bearer ${staff}`;
  const response = await handler(new Request('http://127.0.0.1/functions/v1/hit-or-skip', { method: 'POST', headers, body: raw ?? JSON.stringify({ action, payload, token }) }));
  return { status: response.status, headers: response.headers, body: await response.json() };
 }
 return { db, rpc, handler, call, get rateCalls() { return rateCalls; } };
}
