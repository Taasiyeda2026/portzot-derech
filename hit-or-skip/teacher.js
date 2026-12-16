// Teacher control screen. Every action is authorised on the server (staff JWT +
// room ownership). Phase actions send the step last seen, so double clicks or a
// second tab can never skip a question.
import { api, watchRoom, el, clear, dashboardLogin, signOut, hasStaffSession, qr, joinUrl, remainingMs, timer, fmt, PHASE_TEXT, OPTION_MARKS } from './common.js';
import { productFigure, optionsGrid, leaderboardList, podium, distribution, renderStage } from './views.js';
const app = document.querySelector('#app'), notice = document.querySelector('#notice');
let me = null, state = null, roomId = new URLSearchParams(location.search).get('room'), stop = null, topic = null, fast = null, key = '', roundTimer = null, busy = false, projector = false, autoClosedStep = -1;

function toast(text) { notice.textContent = text; notice.hidden = !text; clearTimeout(toast.t); if (text) toast.t = setTimeout(() => { notice.hidden = true; }, 7000); }
const field = (label, input, hint) => el('label', { class: 'field' }, label, input, hint ? el('small', { class: 'muted' }, hint) : null);

function loginScreen(message = 'כניסה למדריכות דרך חשבון דשבורד תעשיידע.') {
 const go = el('button', { class: 'btn', type: 'button' }, 'כניסה דרך דשבורד תעשיידע');
 go.addEventListener('click', async () => { go.disabled = true; try { await dashboardLogin(); await boot(); } catch (e) { toast(e.message); go.disabled = false; } });
 clear(app).append(el('section', { class: 'panel', style: 'max-width:560px;margin:8vh auto;text-align:center;display:grid;gap:16px' },
  el('h1', { style: 'margin:0' }, 'ניהול משחק HIT or SKIP?'), el('p', {}, message), go));
}

async function boot() {
 if (!hasStaffSession()) return loginScreen();
 try { me = await api('teacher.me'); }
 catch (e) { if (e.status === 401) { signOut(); return loginScreen('ההתחברות הסתיימה. יש להתחבר שוב.'); } if (e.status === 403) return loginScreen('החשבון אינו מורשה לנהל משחק. יש להתחבר עם חשבון עובד פעיל.'); return loginScreen(e.message); }
 document.querySelector('#who').textContent = me.name || '';
 document.querySelector('#admin-link').hidden = !me.is_admin;
 const signout = document.querySelector('#signout'); signout.hidden = false; signout.onclick = () => { signOut(); location.href = 'teacher.html'; };
 if (roomId) return openRoom(roomId);
 home();
}

function settingsForm(current = {}, { submitLabel, onSubmit, withTest = false }) {
 const time = el('input', { type: 'number', min: '5', max: '120', value: current.time_limit ?? 30, required: true });
 const points = el('input', { type: 'number', min: '0', max: '10000', step: '50', value: current.points_correct ?? 1000 });
 const bonus = el('input', { type: 'number', min: '0', max: '5000', step: '50', value: current.speed_bonus ?? 500 });
 const boards = el('input', { type: 'text', inputmode: 'numeric', value: (current.leaderboard_after ?? [3, 6, 9]).join(', ') });
 const test = el('input', { type: 'checkbox' });
 const submit = el('button', { class: 'btn', type: 'submit' }, submitLabel);
 const form = el('form', { class: 'grid-4', style: 'align-items:end' },
  field('זמן מענה ברירת מחדל (שניות)', time), field('נקודות לתשובה נכונה', points), field('בונוס מהירות מרבי', bonus),
  field('טבלת מובילות אחרי שאלות', boards, 'מספרים מופרדים בפסיק'),
  withTest ? el('label', { class: 'field', style: 'grid-template-columns:auto 1fr;align-items:center' }, test, 'חדר בדיקה (שאלות TEST ONLY בלבד)') : null,
  el('div', { class: 'actions' }, submit));
 form.addEventListener('submit', async event => {
  event.preventDefault();
  const list = boards.value.split(/[,\s]+/).filter(Boolean).map(Number);
  const settings = { time_limit: Number(time.value), points_correct: Number(points.value), speed_bonus: Number(bonus.value), leaderboard_after: list };
  if (!list.every(n => Number.isInteger(n) && n > 0)) return toast('רשימת טבלאות המובילות אינה תקינה.');
  submit.disabled = true;
  try { await onSubmit(settings, test.checked); } catch (e) { toast(e.message); } finally { submit.disabled = false; }
 });
 return form;
}

async function home() {
 stop?.(); stop = null; topic = null; key = '';
 const list = el('ul', { class: 'room-list' }, el('li', {}, 'טוענות…'));
 clear(app).append(
  el('section', { class: 'panel' }, el('h2', {}, 'משחק חדש'), el('p', { class: 'muted' }, 'השאלות נלקחות מהמאגר הפעיל בעת פתיחת החדר. ההגדרות ניתנות לשינוי עד תחילת המשחק.'),
   settingsForm({}, { submitLabel: 'פתיחת חדר חדש', withTest: true, onSubmit: async (settings, test_mode) => { const s = await api('teacher.create', { settings, test_mode }); location.search = `?room=${s.room_id}`; } })),
  el('section', { class: 'panel' }, el('h2', {}, 'החדרים שלי מהיממה האחרונה'), list));
 try {
  const { rooms } = await api('teacher.rooms');
  clear(list).append(...(rooms.length ? rooms.map(r => el('li', {}, el('span', {}, el('b', {}, r.code), ' · ', PHASE_TEXT[r.phase], ` · ${r.players} משתתפות · `, new Date(r.created_at).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }), r.test_mode ? el('span', { class: 'test-pill', style: 'margin-inline-start:8px' }, 'TEST ONLY') : null, !r.mine ? el('span', { class: 'muted' }, ' (של מדריכה אחרת)') : null),
   el('a', { class: 'btn small teal', href: `?room=${r.room_id}` }, 'ניהול החדר'))) : [el('li', { class: 'muted' }, 'עדיין לא נפתחו חדרים.')]));
 } catch (e) { clear(list).append(el('li', { class: 'error' }, e.message)); }
}

async function openRoom(id) {
 try { apply(await api('teacher.state', { room_id: id })); }
 catch (e) { if (e.status === 401) return loginScreen('ההתחברות הסתיימה. יש להתחבר שוב.'); clear(app).append(el('section', { class: 'panel' }, el('p', { class: 'error' }, e.message), el('a', { class: 'btn ghost', href: 'teacher.html' }, 'חזרה'))); }
}
async function refresh() { const s = await api('teacher.state', { room_id: roomId }); apply(s); return s; }

function apply(next) {
 state = next;
 if (next.topic !== topic) { topic = next.topic; stop?.(); stop = watchRoom(topic, refresh); }
 clearTimeout(fast);
 if (next.phase === 'question') fast = setTimeout(() => refresh().catch(() => {}), 2500);
 maybeAutoClose();
 render();
}

// Round ends on the server clock deadline or when every active player answered.
function maybeAutoClose() {
 const s = state;
 if (s.phase !== 'question' || autoClosedStep === s.step) return;
 if (busy) { setTimeout(maybeAutoClose, 400); return; }
 const everyone = s.players > 0 && s.answered >= s.players;
 if (everyone || remainingMs(s.question) <= 0) { autoClosedStep = s.step; act('teacher.close'); }
}

async function act(action, extra = {}) {
 if (busy) return; busy = true;
 app.querySelectorAll('[data-act]').forEach(b => { b.disabled = true; });
 try { apply(await api(action, { room_id: roomId, step: state.step, ...extra })); }
 catch (e) { if (action === 'teacher.close') autoClosedStep = -1; toast(e.message); refresh().catch(() => {}); }
 finally { busy = false; app.querySelectorAll('[data-act]').forEach(b => { b.disabled = false; }); }
}
const actBtn = (label, action, cls = 'btn', extra) => el('button', { class: cls, type: 'button', 'data-act': action, onclick: () => act(action, extra) }, label);

function nextLabel(s) {
 const n = s.current_index + 1;
 if (n >= s.total) return 'לתוצאות הסופיות 🏆';
 if (s.phase === 'reveal' && (s.settings.leaderboard_after || []).includes(n)) return 'לטבלת המובילות';
 return 'לשאלה הבאה ←';
}

function playersPanel(s) {
 const items = s.players_list.map(p => el('li', { class: s.phase === 'question' && p.answered ? 'done' : '' },
  s.phase === 'question' ? el('span', { 'aria-label': p.answered ? 'ענתה' : 'טרם ענתה' }, p.answered ? '✓' : '…') : null,
  el('span', { class: 'nm' }, p.nickname), s.phase !== 'lobby' ? el('span', { class: 'chip' }, fmt(p.score)) : null,
  el('button', { class: 'icon-btn', type: 'button', title: 'איפוס כינוי לא הולם', 'aria-label': `איפוס הכינוי ${p.nickname}`, onclick: () => { if (confirm(`להחליף את הכינוי „${p.nickname}” בכינוי כללי?`)) act('teacher.rename', { player_id: p.id }); } }, '✎'),
  el('button', { class: 'icon-btn', type: 'button', title: 'הסרה מהחדר', 'aria-label': `הסרת ${p.nickname} מהחדר`, onclick: () => { if (confirm(`להסיר את „${p.nickname}” מהחדר? לא ניתן יהיה לחזור עם אותו מכשיר.`)) act('teacher.kick', { player_id: p.id }); } }, '✕')));
 return el('section', { class: 'panel', id: 'players-panel' }, el('h2', {}, `משתתפות (${s.players})`, s.phase === 'question' ? ` · ענו ${s.answered}` : ''),
  items.length ? el('ul', { class: 'players' }, items) : el('p', { class: 'muted' }, 'עדיין אין משתתפות. הציגי את ה־QR במקרן.'));
}

function openDisplay() {
 // The key goes in the fragment: it is never sent to a server or referrer.
 const url = new URL('./display.html', location.href); url.hash = `k=${state.display_key}`;
 window.open(url.href, 'hit-or-skip-display', 'noopener');
}

function render() {
 const s = state;
 const k = [s.phase, s.current_index, projector].join('|');
 if (k === key) { // live update: players and counters only
  const panel = app.querySelector('#players-panel'); if (panel) panel.replaceWith(playersPanel(s));
  app.querySelectorAll('[data-live=answered]').forEach(n => { n.textContent = String(s.answered ?? 0); });
  app.querySelectorAll('[data-live=players]').forEach(n => { n.textContent = String(s.players); });
  if (projector) renderStage(app.querySelector('#stage-root'), s, { names: s.players_list.map(p => p.nickname) });
  return;
 }
 key = k; roundTimer?.stop(); roundTimer = null;
 document.body.classList.toggle('projecting', projector);
 if (projector) return renderProjector(s);
 const head = el('section', { class: 'panel', style: 'display:flex;flex-wrap:wrap;gap:14px;align-items:center;justify-content:space-between' },
  el('div', { style: 'display:flex;gap:12px;align-items:center;flex-wrap:wrap' }, el('span', { class: 'big-code', style: 'font-size:32px' }, s.code), el('span', { class: 'phase-pill' }, PHASE_TEXT[s.phase]),
   s.current_index >= 0 ? el('span', { class: 'muted' }, `שאלה ${s.current_index + 1} מתוך ${s.total}`) : el('span', { class: 'muted' }, `${s.total} שאלות`), s.test_mode ? el('span', { class: 'test-pill' }, 'TEST ONLY') : null),
  el('div', { class: 'actions' }, el('button', { class: 'btn teal small', type: 'button', onclick: openDisplay }, 'פתיחת מסך הקרנה'),
   el('button', { class: 'btn ghost small', type: 'button', onclick: () => { projector = true; key = ''; render(); } }, 'הקרנה מהמחשב הזה'),
   s.phase !== 'finished' ? el('button', { class: 'btn danger small', type: 'button', 'data-act': 'finish', onclick: () => { if (confirm('לסיים את המשחק עכשיו ולהציג תוצאות?')) act('teacher.finish'); } }, 'סיום משחק') : null,
   el('a', { class: 'btn ghost small', href: 'teacher.html' }, 'כל החדרים')));
 const main = el('section', { class: 'panel' });
 const q = s.question;
 if (s.phase === 'lobby') {
  const code = el('div', { class: 'qr' });
  const link = joinUrl(s.code);
  main.append(el('h2', {}, 'הצטרפות'), el('div', { class: 'join-box' }, code, el('div', { style: 'display:grid;gap:10px' },
   el('div', { class: 'big-code' }, s.code), el('a', { href: link, target: '_blank', rel: 'noopener', style: 'word-break:break-all' }, link),
   el('div', { class: 'actions' }, el('button', { class: 'btn ghost small', type: 'button', onclick: () => navigator.clipboard?.writeText(link).then(() => toast('הקישור הועתק.')) }, 'העתקת קישור'),
    actBtn('▶ התחלת המשחק', 'teacher.start', 'btn')))));
  qr(code, link);
  const settings = el('details', { class: 'panel' }, el('summary', {}, 'הגדרות ניקוד וזמן (עד תחילת המשחק)'),
   settingsForm(s.settings, { submitLabel: 'שמירת הגדרות', onSubmit: async settings => { apply(await api('teacher.settings', { room_id: roomId, settings })); toast('ההגדרות נשמרו.'); } }));
  clear(app).append(head, main, playersPanel(s), settings);
  return;
 }
 if ((s.phase === 'question' || s.phase === 'reveal') && q) {
  const revealed = s.phase === 'reveal';
  const meta = el('div', { class: 'q-meta' }, el('span', {}, 'ענו ', el('b', { 'data-live': 'answered' }, String(s.answered)), ' מתוך ', el('span', { 'data-live': 'players' }, String(s.players))));
  if (!revealed) { roundTimer = timer(q, { onEnd: maybeAutoClose }); meta.append(roundTimer.node); }
  main.append(el('div', { class: 'grid-2' }, productFigure(q.product_key), el('div', { style: 'display:grid;gap:14px;align-content:start' }, meta,
   el('h2', { class: 'prompt' }, q.prompt), optionsGrid(q.options, { correct: revealed ? q.correct : null, locked: true }),
   revealed ? el('p', { class: 'explain' }, el('strong', {}, 'הסבר: '), q.explanation) : el('p', { class: 'muted' }, 'התשובה הנכונה תיחשף אחרי סגירת הסיבוב.'),
   revealed ? distribution(q.distribution, q.options, q.correct) : null,
   el('div', { class: 'control-bar' }, revealed ? actBtn(nextLabel(s), 'teacher.next') : actBtn('סיום זמן המענה וחשיפה', 'teacher.close'),
    revealed && s.current_index + 1 < s.total && !(s.settings.leaderboard_after || []).includes(s.current_index + 1) ? actBtn('הצגת טבלת מובילות', 'teacher.leaderboard', 'btn ghost') : null))));
 } else if (s.phase === 'leaderboard') {
  main.append(el('h2', {}, 'טבלת המובילות'), leaderboardList(s.leaderboard || []), el('div', { class: 'control-bar', style: 'margin-top:14px' }, actBtn(nextLabel(s), 'teacher.next')));
 } else if (s.phase === 'finished') {
  main.append(el('h2', {}, 'תוצאות סופיות'), podium(s.podium || []), el('h2', { style: 'margin-top:18px' }, 'הדירוג המלא'),
   leaderboardList(s.players_list.map(p => ({ nickname: p.nickname, score: p.score, rank: p.rank }))));
 }
 clear(app).append(head, main, playersPanel(s));
}

// Single-computer mode: the projector stage fills this window with a small
// control dock. The stage shows only public data, like display.html.
function renderProjector(s) {
 const stage = el('div', { id: 'stage-root' });
 const dock = el('div', { class: 'dock', role: 'toolbar', 'aria-label': 'שליטה במשחק' });
 if (s.phase === 'lobby') dock.append(actBtn('▶ התחלה', 'teacher.start', 'btn small'));
 else if (s.phase === 'question') dock.append(actBtn('חשיפה', 'teacher.close', 'btn small'));
 else if (s.phase !== 'finished') dock.append(actBtn(nextLabel(s), 'teacher.next', 'btn small'));
 dock.append(el('button', { class: 'btn ghost small', type: 'button', onclick: () => { projector = false; key = ''; document.exitFullscreen?.().catch(() => {}); render(); } }, 'יציאה מהקרנה'),
  el('button', { class: 'btn ghost small', type: 'button', onclick: () => document.documentElement.requestFullscreen?.().catch(() => {}) }, '⛶'));
 clear(app).append(stage, dock);
 renderStage(stage, s, { names: s.players_list.map(p => p.nickname) });
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && roomId && state) refresh().catch(() => {}); });
boot();
