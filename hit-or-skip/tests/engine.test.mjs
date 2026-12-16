// Integration tests against the real migration in PostgreSQL (PGlite).
import test from 'node:test';
import assert from 'node:assert/strict';
import { database, seed, testQuestion, age, randomToken, TEACHER_A, TEACHER_B, ADMIN, DISABLED, STRANGER } from './database.mjs';

const tokens = n => Array.from({ length: n }, () => randomToken());
async function room(rpc, actor = TEACHER_A, payload = {}) { return rpc('teacher.create', actor, null, payload); }
async function act(rpc, action, state, actor = TEACHER_A) { return rpc(action, actor, null, { room_id: state.room_id, step: state.step }); }
const correctOf = i => i % 4; // testQuestion(i).correct
// Every key named correct/explanation/distribution anywhere in a projection.
function secretKeys(value, found = []) {
 if (Array.isArray(value)) value.forEach(v => secretKeys(v, found));
 else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) { if (['correct', 'explanation', 'distribution', 'is_correct', 'points'].includes(k)) found.push(k); secretKeys(v, found); }
 return found;
}

test('authorization: active staff only, owner-only room control, admin-only content', async () => {
 const { db, rpc } = await database();
 try {
  await seed(rpc, 2);
  assert.equal((await rpc('teacher.me', TEACHER_A)).can_manage, true);
  await assert.rejects(() => rpc('teacher.me', DISABLED), /forbidden/);
  await assert.rejects(() => rpc('teacher.me', STRANGER), /forbidden/);
  await assert.rejects(() => rpc('teacher.me'), /forbidden/);
  const a = await room(rpc, TEACHER_A), b = await room(rpc, TEACHER_B);
  for (const action of ['teacher.state', 'teacher.start', 'teacher.finish', 'teacher.settings'])
   await assert.rejects(() => rpc(action, TEACHER_B, null, { room_id: a.room_id, step: 0, settings: {} }), /forbidden/);
  await assert.rejects(() => rpc('teacher.start', DISABLED, null, { room_id: a.room_id, step: 0 }), /forbidden/);
  assert.deepEqual((await rpc('teacher.rooms', TEACHER_B)).rooms.map(r => r.room_id), [b.room_id]);
  assert.equal((await rpc('teacher.rooms', ADMIN)).rooms.length, 2);
  assert.equal((await rpc('teacher.state', ADMIN, null, { room_id: a.room_id })).room_id, a.room_id);
  await assert.rejects(() => rpc('admin.questions', TEACHER_A), /forbidden/);
  await assert.rejects(() => rpc('admin.save', TEACHER_A, null, { question: testQuestion(0) }), /forbidden/);
  // Client roles cannot touch tables or the gateway function directly.
  for (const role of ['anon', 'authenticated']) {
   await db.exec(`set role ${role}`);
   for (const table of ['hos_questions', 'hos_rooms', 'hos_room_questions', 'hos_players', 'hos_answers'])
    await assert.rejects(() => db.query(`select * from public.${table}`), /permission denied/);
   await assert.rejects(() => db.query("select public.hos_rpc('teacher.me')"), /permission denied/);
   await assert.rejects(() => db.query("select public.hos_rate_limit('x',1)"), /permission denied/);
   await db.exec('reset role');
  }
  const rls = await db.query("select relname from pg_class where relname like 'hos_%' and relkind='r' and relnamespace='public'::regnamespace and not relrowsecurity");
  assert.deepEqual(rls.rows, []);
 } finally { await db.close(); }
});

test('question bank validation, drafts, TEST ONLY isolation and immutable snapshot', async () => {
 const { db, rpc } = await database();
 try {
  await assert.rejects(() => rpc('admin.save', ADMIN, null, { question: { ...testQuestion(0), options: ['א', 'א', 'ב', 'ג'] } }), /invalid_question/);
  await assert.rejects(() => rpc('admin.save', ADMIN, null, { question: { ...testQuestion(0), explanation: ' ' } }), /invalid_question/);
  await assert.rejects(() => rpc('admin.save', ADMIN, null, { question: { ...testQuestion(0), correct: null } }), /invalid_question/);
  await assert.rejects(() => rpc('admin.save', ADMIN, null, { question: { ...testQuestion(0), product_key: 'unknown' } }), /invalid_question/);
  const draft = await rpc('admin.save', ADMIN, null, { question: { ...testQuestion(0), status: 'draft', correct: null, explanation: '' } });
  assert.equal(draft.problem, 'correct');
  await assert.rejects(() => room(rpc), /no_questions/);
  const saved = await seed(rpc, 3);
  const r = await room(rpc);
  assert.equal(r.total, 3);
  // Editing the bank after the room opened does not change the running game.
  await rpc('admin.save', ADMIN, null, { question: { ...saved[0], prompt: 'TEST ONLY — נערך אחרי הפתיחה' } });
  await rpc('admin.delete', ADMIN, null, { id: saved[1].id });
  const s = await act(rpc, 'teacher.start', r);
  assert.equal(s.question.prompt, 'TEST ONLY — שאלת בדיקה 1');
  assert.equal(s.total, 3);
  const bank = await rpc('admin.questions', ADMIN);
  assert.equal(bank.questions.length, 3);
  assert.equal(bank.products.length, 19);
 } finally { await db.close(); }
});

test('test rooms: admin only (server-enforced) and fully separated from the official bank', async () => {
 const { db, rpc } = await database();
 try {
  await seed(rpc, 2);                        // official bank
  await seed(rpc, 3, { test_only: true });   // test bank
  for (const actor of [TEACHER_A, TEACHER_B]) await assert.rejects(() => room(rpc, actor, { test_mode: true }), /forbidden/);
  assert.equal((await db.query('select count(*)::int n from public.hos_rooms')).rows[0].n, 0);
  const regular = await room(rpc, TEACHER_A);
  assert.equal(regular.total, 2); assert.equal(regular.test_mode, false);
  const test = await room(rpc, ADMIN, { test_mode: true });
  assert.equal(test.total, 3); assert.equal(test.test_mode, true);
  const adminRegular = await room(rpc, ADMIN);
  assert.equal(adminRegular.total, 2);
  // Admin may still manage a teacher's room; teachers only their own.
  assert.equal((await rpc('teacher.state', ADMIN, null, { room_id: regular.room_id })).room_id, regular.room_id);
  await assert.rejects(() => rpc('teacher.state', TEACHER_A, null, { room_id: test.room_id }), /forbidden/);
 } finally { await db.close(); }
});

test('35 players, 12 questions: scoring, secrecy, idempotency, late answers, leaderboards and podium', async () => {
 const { db, rpc } = await database();
 try {
  await seed(rpc, 12);
  let s = await room(rpc);
  assert.match(s.code, /^\d{6}$/);
  const players = tokens(35);
  for (const [i, t] of players.entries()) await rpc('participant.join', null, t, { code: s.code, nickname: `שחקנית ${i + 1}` });
  await assert.rejects(() => rpc('participant.join', null, randomToken(), { code: s.code, nickname: 'שחקנית 1' }), /nickname_taken/);
  await assert.rejects(() => rpc('participant.join', null, randomToken(), { code: '000000', nickname: 'x' }), /room_unavailable/);
  // Refresh/rejoin keeps the same player.
  const again = await rpc('participant.join', null, players[0], { code: s.code, nickname: 'אחר' });
  assert.equal(again.me.nickname, 'שחקנית 1');
  s = await rpc('teacher.state', TEACHER_A, null, { room_id: s.room_id });
  assert.equal(s.players, 35);
  await assert.rejects(() => rpc('participant.answer', null, players[0], { position: 0, choice: 0 }), /round_closed/);

  s = await act(rpc, 'teacher.start', s);
  // Double click on start is a no-op, not a skipped question.
  const repeat = await rpc('teacher.start', TEACHER_A, null, { room_id: s.room_id, step: s.step - 1 });
  assert.equal(repeat.current_index, 0);
  assert.equal(repeat.phase, 'question');
  for (let qi = 0; qi < 12; qi++) {
   assert.equal(s.phase, 'question'); assert.equal(s.current_index, qi);
   // Correct answer is absent from every projection while the round is open.
   const views = [s, await rpc('participant.state', null, players[0]), await rpc('display.state', null, s.display_key)];
   for (const view of views) assert.deepEqual(secretKeys(view.question), [], `question ${qi} leaks`);
   await age(db, s.room_id, 6); // six seconds after opening
   for (const [pi, t] of players.entries()) {
    if (pi === 34) continue; // one player never answers
    const choice = pi % 2 === 0 ? correctOf(qi) : (correctOf(qi) + 1) % 4;
    const result = await rpc('participant.answer', null, t, { position: qi, choice });
    assert.equal(result.result, 'accepted');
    assert.equal(result.me.answer.accepted, true);
    assert.deepEqual(secretKeys(result.question), []);
    assert.equal(result.me.answer.is_correct, undefined);
    if (pi === 0) {
     // Duplicate submission: idempotent, a changed choice is ignored.
     assert.equal((await rpc('participant.answer', null, t, { position: qi, choice })).result, 'accepted');
     assert.equal((await rpc('participant.answer', null, t, { position: qi, choice: (choice + 2) % 4 })).result, 'already_answered');
    }
   }
   const mid = await rpc('teacher.state', TEACHER_A, null, { room_id: s.room_id });
   assert.equal(mid.answered, 34);
   assert.deepEqual(secretKeys(mid.question), []);
   s = await act(rpc, 'teacher.close', mid);
   assert.equal(s.phase, 'reveal');
   assert.equal(s.question.correct, correctOf(qi));
   assert.equal(s.question.distribution.reduce((a, b) => a + b, 0), 34);
   // Answer arriving after close is rejected, even within the original 30s.
   await assert.rejects(() => rpc('participant.answer', null, players[34], { position: qi, choice: correctOf(qi) }), /round_closed/);
   const mine = await rpc('participant.state', null, players[0]);
   assert.equal(mine.me.answer.is_correct, true);
   assert.ok(mine.me.answer.points > 1390 && mine.me.answer.points <= 1400, String(mine.me.answer.points));
   assert.equal(mine.me.score, (await db.query('select sum(points)::int n from public.hos_answers a join public.hos_players p on p.id=a.player_id where p.nickname=$1', ['שחקנית 1'])).rows[0].n);
   s = await act(rpc, 'teacher.next', s);
   if ([3, 6, 9].includes(qi + 1)) {
    assert.equal(s.phase, 'leaderboard');
    assert.equal(s.leaderboard.length, 10);
    assert.equal((await rpc('participant.state', null, players[1])).leaderboard.length, 5);
    s = await act(rpc, 'teacher.next', s);
   }
  }
  assert.equal(s.phase, 'finished');
  assert.equal(s.podium.length, 3);
  // Every stored answer follows the formula from the server-measured time.
  const rows = (await db.query('select is_correct,points,elapsed_ms from public.hos_answers')).rows;
  assert.equal(rows.length, 12 * 34);
  for (const a of rows) assert.equal(a.points, a.is_correct ? 1000 + Math.round(500 * Math.max(0, 30000 - a.elapsed_ms) / 30000) : 0);
  assert.ok(rows.every(a => a.elapsed_ms >= 6000 && a.elapsed_ms < 9000));
  const final = await rpc('teacher.state', TEACHER_A, null, { room_id: s.room_id });
  for (const t of players) { const me = (await rpc('participant.state', null, t)).me; const row = final.players_list.find(p => p.id === me.id); assert.equal(me.score, row.score); assert.equal(me.rank, row.rank); }
  const scores = final.players_list.map(p => p.score);
  assert.deepEqual(scores, [...scores].sort((a, b) => b - a));
  assert.equal(final.players_list.filter(p => p.score > 12 * 1390).length, 17);
  assert.equal(final.players_list.at(-1).score, 0);
  assert.deepEqual(s.podium.map(p => p.nickname), final.players_list.slice(0, 3).map(p => p.nickname));
  const display = await rpc('display.state', null, final.display_key);
  assert.deepEqual(display.podium, s.podium);
  assert.equal(display.players_list, undefined);
  assert.equal(display.display_key, undefined);
  await assert.rejects(() => act(rpc, 'teacher.next', final), /invalid_phase/);
  await assert.rejects(() => rpc('participant.join', null, randomToken(), { code: s.code, nickname: 'מאוחרת' }), /room_unavailable/);
 } finally { await db.close(); }
});

test('server clock decides: deadline, speed bonus and tie-break by response time', async () => {
 const { db, rpc } = await database();
 try {
  await seed(rpc, 2);
  let s = await room(rpc, TEACHER_A, { settings: { points_correct: 1000, speed_bonus: 500, time_limit: 20, leaderboard_after: [] } });
  const [fast, slow, late] = tokens(3);
  for (const [i, t] of [fast, slow, late].entries()) await rpc('participant.join', null, t, { code: s.code, nickname: 'n' + i });
  s = await act(rpc, 'teacher.start', s);
  assert.equal(Date.parse(s.question.deadline) - Date.parse(s.question.started_at), 20000);
  await rpc('participant.answer', null, fast, { position: 0, choice: 0, answered_at: '2000-01-01T00:00:00Z', elapsed_ms: 0 }); // client time is ignored
  await age(db, s.room_id, 10);
  await rpc('participant.answer', null, slow, { position: 0, choice: 0 });
  await age(db, s.room_id, 11); // deadline passed on the server
  await assert.rejects(() => rpc('participant.answer', null, late, { position: 0, choice: 0 }), /round_closed/);
  s = await act(rpc, 'teacher.close', await rpc('teacher.state', TEACHER_A, null, { room_id: s.room_id }));
  const f = await rpc('participant.state', null, fast), sl = await rpc('participant.state', null, slow);
  assert.ok(f.me.score >= 1495 && f.me.score <= 1500, String(f.me.score));
  assert.equal(sl.me.score, 1250);
  assert.equal(f.me.rank, 1); assert.equal(sl.me.rank, 2);
  // Equal score: faster correct answers win the tie.
  await db.query('update public.hos_answers set points=1000');
  const tied = await rpc('teacher.state', TEACHER_A, null, { room_id: s.room_id });
  assert.deepEqual(tied.players_list.map(p => [p.nickname, p.rank]), [['n0', 1], ['n1', 2], ['n2', 3]]);
  s = await act(rpc, 'teacher.next', tied); // leaderboard disabled → next question
  assert.equal(s.phase, 'question'); assert.equal(s.current_index, 1);
  s = await act(rpc, 'teacher.close', s);
  s = await act(rpc, 'teacher.next', s);
  assert.equal(s.phase, 'finished');
 } finally { await db.close(); }
});

test('parallel rooms stay isolated; kick, rename, settings and expiry', async () => {
 const { db, rpc } = await database();
 try {
  await seed(rpc, 3);
  const rooms = [await room(rpc, TEACHER_A), await room(rpc, TEACHER_B), await room(rpc, ADMIN)];
  assert.equal(new Set(rooms.map(r => r.code)).size, 3);
  const players = rooms.map(() => tokens(12));
  await Promise.all(rooms.flatMap((r, i) => players[i].map((t, j) => rpc('participant.join', null, t, { code: r.code, nickname: `p${j}` }))));
  const owners = [TEACHER_A, TEACHER_B, ADMIN];
  const started = await Promise.all(rooms.map((r, i) => act(rpc, 'teacher.start', r, owners[i])));
  await Promise.all(players.flatMap((list, i) => list.map(t => rpc('participant.answer', null, t, { position: 0, choice: i }))));
  for (const [i, s] of started.entries()) {
   const state = await rpc('teacher.state', owners[i], null, { room_id: s.room_id });
   assert.equal(state.players, 12); assert.equal(state.answered, 12);
  }
  // A token from one room cannot be replayed into another room.
  await assert.rejects(() => rpc('participant.join', null, players[0][0], { code: rooms[1].code, nickname: 'x' }), /invalid_token/);
  // Settings only in the lobby; validation.
  await assert.rejects(() => rpc('teacher.settings', TEACHER_A, null, { room_id: rooms[0].room_id, settings: {} }), /invalid_phase/);
  const lobby = await room(rpc);
  await assert.rejects(() => rpc('teacher.settings', TEACHER_A, null, { room_id: lobby.room_id, settings: { time_limit: 2 } }), /invalid_settings/);
  const changed = await rpc('teacher.settings', TEACHER_A, null, { room_id: lobby.room_id, settings: { time_limit: 45, points_correct: 800, speed_bonus: 0, leaderboard_after: [2] } });
  assert.deepEqual(changed.settings, { time_limit: 45, points_correct: 800, speed_bonus: 0, leaderboard_after: [2] });
  // Kick and rename an inappropriate nickname.
  const [bad, other] = tokens(2);
  await rpc('participant.join', null, bad, { code: lobby.code, nickname: 'כינוי לא ראוי' });
  await rpc('participant.join', null, other, { code: lobby.code, nickname: 'שחקנית 2' });
  let st = await rpc('teacher.state', TEACHER_A, null, { room_id: lobby.room_id });
  const badId = st.players_list.find(p => p.nickname === 'כינוי לא ראוי').id;
  st = await rpc('teacher.rename', TEACHER_A, null, { room_id: lobby.room_id, player_id: badId });
  assert.ok(st.players_list.every(p => p.nickname !== 'כינוי לא ראוי'));
  assert.equal(new Set(st.players_list.map(p => p.nickname)).size, 2);
  await assert.rejects(() => rpc('teacher.kick', TEACHER_B, null, { room_id: lobby.room_id, player_id: badId }), /forbidden/);
  st = await rpc('teacher.kick', TEACHER_A, null, { room_id: lobby.room_id, player_id: badId });
  assert.equal(st.players, 1);
  await assert.rejects(() => rpc('participant.state', null, bad), /removed/);
  await assert.rejects(() => rpc('participant.join', null, bad, { code: lobby.code, nickname: 'שוב' }), /removed/);
  // Expiry closes the room for everyone.
  await db.query("update public.hos_rooms set expires_at=now()-interval '1 second' where id=$1", [lobby.room_id]);
  assert.equal((await rpc('participant.state', null, other)).phase, 'finished');
  await assert.rejects(() => act(rpc, 'teacher.start', st), /room_expired/);
  // Retention removes rooms older than 30 days with all their data.
  await db.query("update public.hos_rooms set created_at=now()-interval '31 days' where id=$1", [lobby.room_id]);
  assert.equal((await db.query('select hos_private.cleanup() as n')).rows[0].n, 1);
  assert.equal((await db.query('select count(*)::int n from public.hos_players where room_id=$1', [lobby.room_id])).rows[0].n, 0);
  assert.equal((await db.query("select count(*)::int n from cron.jobs where name='hit-or-skip-retention'")).rows[0].n, 1);
  // Realtime topics carry no names, codes or answers: only random identifiers.
  const topics = (await db.query('select distinct topic from realtime.sent')).rows.map(r => r.topic);
  assert.ok(topics.length > 0 && topics.every(t => /^hos(-staff)?:[0-9a-f]{48}$/.test(t)));
 } finally { await db.close(); }
});

test('early finish, explicit leaderboard and phase guards', async () => {
 const { db, rpc } = await database();
 try {
  await seed(rpc, 4);
  let s = await room(rpc);
  const t = randomToken();
  await rpc('participant.join', null, t, { code: s.code, nickname: 'אחת' });
  await assert.rejects(() => act(rpc, 'teacher.close', s), /invalid_phase/);
  s = await act(rpc, 'teacher.start', s);
  await assert.rejects(() => act(rpc, 'teacher.leaderboard', s), /invalid_phase/);
  await rpc('participant.answer', null, t, { position: 0, choice: 0 });
  await assert.rejects(() => rpc('participant.answer', null, t, { position: 1, choice: 0 }), /round_closed/);
  s = await act(rpc, 'teacher.close', s);
  s = await act(rpc, 'teacher.leaderboard', s);
  assert.equal(s.phase, 'leaderboard');
  assert.equal(s.leaderboard[0].nickname, 'אחת');
  s = await act(rpc, 'teacher.next', s);
  assert.equal(s.current_index, 1);
  s = await rpc('teacher.finish', TEACHER_A, null, { room_id: s.room_id });
  assert.equal(s.phase, 'finished');
  await assert.rejects(() => rpc('participant.answer', null, t, { position: 1, choice: 0 }), /round_closed/);
  const score = (await rpc('participant.state', null, t)).me.score;
  assert.ok(score > 1490 && score <= 1500, String(score));
  await assert.rejects(() => rpc('display.state', null, 'f'.repeat(48)), /invalid_token/);
 } finally { await db.close(); }
});
