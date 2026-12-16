// The real Edge handler against the real migration (PGlite).
import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from './harness.mjs';
import { seed, randomToken, ADMIN } from './database.mjs';
import { nickname, question, settings } from '../../supabase/functions/hit-or-skip/domain.mjs';

test('gateway: origin, auth, validation, headers and error mapping', async () => {
 const h = await harness();
 try {
  await seed(h.rpc, 3);
  assert.equal((await h.call('teacher.me', {}, { origin: 'https://evil.example', staff: 'a' })).status, 403);
  const preflight = await h.handler(new Request('http://x/', { method: 'OPTIONS', headers: { Origin: 'https://portzot-derech.org' } }));
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://portzot-derech.org');
  assert.equal((await h.call('teacher.me')).status, 401);
  assert.equal((await h.call('teacher.me', {}, { staff: 'forged' })).status, 401);
  assert.equal((await h.call('teacher.me', {}, { staff: 'disabled' })).status, 403);
  assert.equal((await h.call('teacher.me', {}, { staff: 'stranger' })).status, 403);
  assert.equal((await h.call('admin.questions', {}, { staff: 'a' })).status, 403);
  assert.equal((await h.call('admin.questions', {}, { staff: 'admin' })).status, 200);
  assert.equal((await h.call('nope', {}, { staff: 'a' })).status, 400);
  assert.equal((await h.call('teacher.me', {}, { staff: 'a', raw: '{bad json' })).status, 400);
  assert.equal((await h.call('teacher.me', {}, { staff: 'a', raw: JSON.stringify({ action: 'teacher.me', payload: { x: 'y'.repeat(20000) } }) })).status, 400);
  const created = await h.call('teacher.create', { settings: { time_limit: 30 } }, { staff: 'a' });
  assert.equal(created.status, 200);
  assert.equal(created.headers.get('cache-control'), 'no-store, private');
  const room = created.body;
  assert.equal((await h.call('teacher.state', { room_id: room.room_id }, { staff: 'b' })).status, 403);
  assert.equal((await h.call('teacher.state', { room_id: 'not-a-uuid' }, { staff: 'a' })).status, 400);
  assert.equal((await h.call('teacher.create', { settings: { time_limit: 1 } }, { staff: 'a' })).body.error.code, 'invalid_settings');
  // A regular employee cannot open a test room even by calling the API directly.
  const sneaky = await h.call('teacher.create', { test_mode: true }, { staff: 'b' });
  assert.equal(sneaky.status, 403); assert.equal(sneaky.body.error.code, 'forbidden');
  // Participants: tokens must be well-formed; nicknames are validated.
  const token = randomToken();
  assert.equal((await h.call('participant.join', { code: room.code, nickname: 'x' }, { token: 'short' })).status, 401);
  const xss = await h.call('participant.join', { code: room.code, nickname: '<img src=x onerror=alert(1)>' }, { token });
  assert.equal(xss.body.error.code, 'invalid_nickname');
  const joined = await h.call('participant.join', { code: room.code, nickname: '  נועה 🌟  ' }, { token });
  assert.equal(joined.status, 200);
  assert.equal(joined.body.me.nickname, 'נועה 🌟');
  assert.equal(joined.body.display_key, undefined);
  assert.equal(joined.body.players_list, undefined);
  // Display key only works as display, and exposes no management data.
  const display = await h.call('display.state', {}, { token: room.display_key });
  assert.equal(display.status, 200);
  for (const key of ['display_key', 'players_list', 'settings', 'room_id']) assert.equal(display.body[key], undefined);
  assert.equal((await h.call('participant.state', {}, { token: room.display_key })).status, 401);
  // Phase actions; extra fields such as a client timestamp are dropped.
  const started = await h.call('teacher.start', { room_id: room.room_id, step: room.step }, { staff: 'a' });
  assert.equal(started.body.phase, 'question');
  assert.equal(started.body.question.correct, undefined);
  const answer = await h.call('participant.answer', { position: 0, choice: 1, answered_at: 0, points: 999999 }, { token });
  assert.equal(answer.body.result, 'accepted');
  assert.equal(answer.body.me.score, 0);
  assert.equal((await h.call('participant.answer', { position: 0, choice: 7 }, { token })).status, 400);
  const closed = await h.call('teacher.close', { room_id: room.room_id, step: started.body.step }, { staff: 'a' });
  assert.equal(closed.body.question.correct, 0);
  const late = await h.call('participant.answer', { position: 0, choice: 0 }, { token: randomToken() });
  assert.equal(late.status, 401);
  assert.equal((await h.call('participant.state', {}, { token })).body.me.answer.is_correct, false);
  // Admin content via gateway.
  const saved = await h.call('admin.save', { question: { product_key: 'waze', prompt: 'טיוטה', status: 'draft' } }, { staff: 'admin' });
  assert.equal(saved.status, 200); assert.equal(saved.body.status, 'draft');
  assert.equal((await h.call('admin.save', { question: { product_key: 'waze', status: 'active' } }, { staff: 'admin' })).body.error.code, 'invalid_question');
  assert.equal((await h.call('admin.delete', { id: saved.body.id }, { staff: 'admin' })).body.deleted, true);
  // Error bodies never contain SQL details.
  assert.doesNotMatch(JSON.stringify(late.body), /hos_|select|plpgsql/i);
 } finally { await h.db.close(); }
});

test('gateway rate limits per device token and per staff account', async () => {
 const h = await harness({ limits: { staff: 5, ip: 1000, token: 3 } });
 try {
  await seed(h.rpc, 1);
  const room = (await h.call('teacher.create', {}, { staff: 'a' })).body;
  const token = randomToken();
  for (let i = 0; i < 3; i++) assert.equal((await h.call('participant.join', { code: room.code, nickname: 'קצב' }, { token })).status, 200);
  assert.equal((await h.call('participant.state', {}, { token })).status, 429);
  assert.equal((await h.call('participant.join', { code: room.code, nickname: 'אחרת' }, { token: randomToken() })).status, 200);
  const results = [];
  for (let i = 0; i < 6; i++) results.push((await h.call('teacher.me', {}, { staff: 'b' })).status);
  assert.deepEqual(results, [200, 200, 200, 200, 200, 429]);
 } finally { await h.db.close(); }
});

test('domain validation', () => {
 assert.equal(nickname('דנה'), 'דנה');
 assert.equal(nickname(' a \t  b '), 'a b');
 for (const bad of ['', ' ', 'x'.repeat(21), '<b>', 'a&b', 'a‮b', 'a"b', 'a\u0000b', 42, null]) assert.equal(nickname(bad), null, String(bad));
 assert.deepEqual(settings(undefined), {});
 assert.equal(settings({ time_limit: 4 }), null);
 assert.equal(settings({ leaderboard_after: [0] }), null);
 assert.deepEqual(settings({ time_limit: 20, leaderboard_after: [4, 8] }), { time_limit: 20, leaderboard_after: [4, 8] });
 assert.equal(question({ product_key: 'nope' }), null);
 assert.equal(question({ product_key: 'jbl', options: ['a', 'b', 'c'] }), null);
 assert.equal(question({ product_key: 'jbl', id: 'x' }), null);
 assert.equal(question({ product_key: 'jbl' }).status, 'draft');
});

test('load: 3 parallel rooms × 35 phones through the gateway, one round each', async () => {
 const h = await harness();
 try {
  await seed(h.rpc, 12);
  const staff = ['a', 'b', 'admin'];
  const rooms = await Promise.all(staff.map(s => h.call('teacher.create', {}, { staff: s }).then(r => r.body)));
  const phones = rooms.map(() => Array.from({ length: 35 }, () => randomToken()));
  const joins = await Promise.all(rooms.flatMap((r, i) => phones[i].map((t, j) => h.call('participant.join', { code: r.code, nickname: `טלפון ${j + 1}` }, { token: t }))));
  assert.ok(joins.every(j => j.status === 200));
  const started = await Promise.all(rooms.map((r, i) => h.call('teacher.start', { room_id: r.room_id, step: r.step }, { staff: staff[i] }).then(x => x.body)));
  // Every phone double-taps: 210 requests, 105 answers stored.
  const answers = await Promise.all(phones.flatMap(list => list.flatMap(t => [0, 1].map(() => h.call('participant.answer', { position: 0, choice: 0 }, { token: t })))));
  assert.ok(answers.every(a => a.status === 200 && a.body.result === 'accepted'));
  assert.equal((await h.db.query('select count(*)::int n from public.hos_answers')).rows[0].n, 105);
  for (const [i, s] of started.entries()) {
   const state = (await h.call('teacher.state', { room_id: s.room_id }, { staff: staff[i] })).body;
   assert.equal(state.players, 35); assert.equal(state.answered, 35);
  }
 } finally { await h.db.close(); }
});

test('timing plan: default 12-question game fits the 25-minute activity', () => {
 // Worst case: every round runs the full 30 s, 40 s per reveal/explanation,
 // 20 s for each of the three leaderboards, 4 min joining, 2 min final podium.
 const seconds = 4 * 60 + 12 * (30 + 40) + 3 * 20 + 2 * 60;
 assert.ok(seconds <= 25 * 60, `${seconds / 60} min`);
});
