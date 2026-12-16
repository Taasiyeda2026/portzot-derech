import { nickname, isRoomCode, isUuid, settings, question } from './domain.mjs';
const ORIGINS = ['https://portzot-derech.org', 'https://www.portzot-derech.org', 'https://taasiyeda2026.github.io'];
const ACTIONS = new Set(['teacher.me','teacher.rooms','teacher.create','teacher.state','teacher.settings','teacher.start','teacher.close','teacher.next','teacher.leaderboard','teacher.finish','teacher.kick','teacher.rename',
 'admin.questions','admin.save','admin.delete','display.state','participant.join','participant.state','participant.answer']);
export const ERRORS = {
 forbidden: 'אין הרשאה לפעולה זו.', unauthorized: 'ההתחברות פגה. יש להתחבר שוב דרך הדשבורד.',
 invalid_request: 'הבקשה אינה תקינה. רענני ונסי שוב.', invalid_token: 'ההשתתפות אינה זמינה. יש להיכנס שוב עם קוד החדר.',
 invalid_nickname: 'הכינוי צריך להכיל 1–20 תווים: אותיות, ספרות, רווח או אימוג׳י.',
 nickname_taken: 'הכינוי הזה כבר תפוס בחדר. בחרי כינוי אחר.', removed: 'המדריכה הסירה את ההשתתפות מהחדר.',
 room_unavailable: 'לא נמצא משחק פעיל עם הקוד הזה. בדקי את הקוד מול המסך.', room_closed: 'המשחק הסתיים או שתוקפו פג.',
 room_full: 'החדר מלא.', room_expired: 'תוקף החדר הסתיים. פתחי חדר חדש.',
 round_closed: 'הזמן לשאלה הזאת נגמר. התשובה לא נקלטה.', invalid_phase: 'הפעולה אינה זמינה בשלב הזה של המשחק.',
 invalid_settings: 'הגדרות המשחק אינן תקינות.', invalid_question: 'השאלה אינה תקינה. שאלה פעילה דורשת מוצר, נוסח, ארבע תשובות שונות, תשובה נכונה והסבר.',
 no_questions: 'אין שאלות פעילות במאגר. יש לפנות למנהלת המערכת.',
 rate_limited: 'בוצעו בקשות רבות מדי. המתיני כמה שניות ונסי שוב.',
 server_error: 'לא ניתן להשלים את הפעולה כרגע. נסי שוב.',
};
const STATUS = { forbidden: 403, unauthorized: 401, invalid_token: 401, removed: 403, rate_limited: 429, server_error: 503 };
function fail(code) { return Object.assign(new Error(code), { status: STATUS[code] || 400 }); }
async function boundedJson(req) {
 const reader = req.body?.getReader(); if (!reader) throw fail('invalid_request');
 let length = 0; const chunks = [];
 try { while (true) { const { done, value } = await reader.read(); if (done) break; length += value.length; if (length > 16384) { await reader.cancel(); throw fail('invalid_request'); } chunks.push(value); } }
 finally { reader.releaseLock(); }
 const bytes = new Uint8Array(length); let offset = 0; for (const c of chunks) { bytes.set(c, offset); offset += c.length; }
 try { return JSON.parse(new TextDecoder().decode(bytes)); } catch { throw fail('invalid_request'); }
}
async function sha(value) {
 const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
 return Array.from(new Uint8Array(digest), v => v.toString(16).padStart(2, '0')).join('');
}
// Payload is rebuilt from an allowlist per action: unknown fields never reach SQL.
function sanitize(action, payload) {
 const room = () => { if (!isUuid(payload.room_id)) throw fail('invalid_request'); return payload.room_id; };
 const step = () => { if (!Number.isInteger(payload.step) || payload.step < 0) throw fail('invalid_request'); return payload.step; };
 switch (action) {
  case 'teacher.me': case 'teacher.rooms': case 'admin.questions': case 'display.state': case 'participant.state': return {};
  case 'teacher.create': { const s = settings(payload.settings); if (!s) throw fail('invalid_settings'); return { settings: s, test_mode: payload.test_mode === true }; }
  case 'teacher.settings': { const s = settings(payload.settings); if (!s) throw fail('invalid_settings'); return { room_id: room(), settings: s }; }
  case 'teacher.state': case 'teacher.finish': return { room_id: room() };
  case 'teacher.start': case 'teacher.close': case 'teacher.next': case 'teacher.leaderboard': return { room_id: room(), step: step() };
  case 'teacher.kick': case 'teacher.rename': if (!isUuid(payload.player_id)) throw fail('invalid_request'); return { room_id: room(), player_id: payload.player_id };
  case 'admin.save': { const q = question(payload.question); if (!q) throw fail('invalid_question'); return { question: q }; }
  case 'admin.delete': if (!isUuid(payload.id)) throw fail('invalid_request'); return { id: payload.id };
  case 'participant.join': { if (!isRoomCode(payload.code)) throw fail('room_unavailable'); const name = nickname(payload.nickname); if (!name) throw fail('invalid_nickname'); return { code: payload.code, nickname: name }; }
  case 'participant.answer':
   if (!Number.isInteger(payload.position) || payload.position < 0 || payload.position > 1000 || !Number.isInteger(payload.choice) || payload.choice < 0 || payload.choice > 3) throw fail('invalid_request');
   // Only position and choice are forwarded: any client timestamp is ignored.
   return { position: payload.position, choice: payload.choice };
 }
 throw fail('invalid_request');
}
export function createHandler({ client, allowedOrigins = ORIGINS, limits = { staff: 600, ip: 3000, token: 120 } }) {
 async function limited(key, limit) {
  const { data, error } = await client.rpc('hos_rate_limit', { p_key: await sha(key), p_limit: limit });
  if (error || !data) throw fail('rate_limited');
 }
 return async req => {
  const origin = req.headers.get('origin');
  const headers = { 'Cache-Control': 'no-store, private', 'Pragma': 'no-cache', 'Vary': 'Origin', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
   'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
  if (allowedOrigins.includes(origin)) headers['Access-Control-Allow-Origin'] = origin;
  const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' } });
  try {
   if (!allowedOrigins.includes(origin)) throw fail('forbidden');
   if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
   if (req.method !== 'POST' || !req.headers.get('content-type')?.startsWith('application/json')) throw fail('invalid_request');
   const body = await boundedJson(req);
   const { action, token } = body || {};
   if (!ACTIONS.has(action) || !body.payload || typeof body.payload !== 'object' || Array.isArray(body.payload)) throw fail('invalid_request');
   let actor = null;
   const ip = req.headers.get('cf-connecting-ip')?.trim() || (req.headers.get('x-forwarded-for') || 'unknown').split(',').at(-1).trim();
   if (action.startsWith('teacher.') || action.startsWith('admin.')) {
    const bearer = /^Bearer ([^\s]+)$/i.exec(req.headers.get('authorization') || '');
    if (!bearer) throw fail('unauthorized');
    const { data, error } = await client.auth.getUser(bearer[1]);
    if (error || !data?.user?.id) throw fail('unauthorized');
    actor = data.user.id;
    await limited('staff:' + actor, limits.staff);
   } else {
    const pattern = action === 'display.state' ? /^[0-9a-f]{48}$/ : /^[0-9a-f]{64}$/;
    if (typeof token !== 'string' || !pattern.test(token)) throw fail('invalid_token');
    // A whole class usually shares one school IP, so the per-IP ceiling is
    // generous and each device token has its own tighter limit.
    await limited('ip:' + ip, limits.ip);
    await limited('token:' + token, limits.token);
   }
   const payload = sanitize(action, body.payload);
   const { data, error } = await client.rpc('hos_rpc', { p_action: action, p_actor: actor, p_token: actor ? null : token, p_payload: payload });
   if (error) { const code = ERRORS[error.message] ? error.message : 'server_error'; throw fail(code); }
   return json(data);
  } catch (e) {
   const code = ERRORS[e.message] ? e.message : 'server_error';
   return json({ error: { code, message: ERRORS[code] } }, e.status || STATUS[code] || 400);
  }
 };
}
