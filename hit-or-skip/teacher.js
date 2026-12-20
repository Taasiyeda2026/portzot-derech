// Teacher control screen. Every action is authorised on the server (staff JWT +
// room ownership). Phase actions send the step last seen, so double clicks or a
// second tab can never skip a question.
import { lessonText } from '../js/lesson-six-language.js';
import { api, watchRoom, el, clear, dashboardLogin, signOut, hasStaffSession, qr, joinUrl, remainingMs, timer, fmt, PHASE_TEXT, OPTION_MARKS } from './common.js';
import { productFigure, optionsGrid, leaderboardList, podium, distribution, renderStage, confetti } from './views.js';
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

const DEFAULTS = { time_limit: 30, points_correct: 1000, speed_bonus: 500, leaderboard_after: [3, 6, 9] };
// Advanced settings. Question numbers for leaderboards are toggle chips laid
// out left-to-right (3, 6, 9 — never mirrored by RTL).
function settingsForm(current = {}, { submitLabel, onSubmit, withTest = false }) {
 const value = { ...DEFAULTS, ...current };
 const num = (v, min, max, step = 1) => el('input', { type: 'number', min: String(min), max: String(max), step: String(step), value: v, required: true, dir: 'ltr', inputmode: 'numeric' });
 const time = num(value.time_limit, 5, 120), points = num(value.points_correct, 0, 10000, 50), bonus = num(value.speed_bonus, 0, 5000, 50);
 const chosen = new Set(value.leaderboard_after);
 const chips = el('div', { class: 'chips', dir: 'ltr', role: 'group', 'aria-label': 'טבלת מובילות אחרי שאלה' },
  Array.from({ length: 11 }, (_, i) => i + 1).map(n => {
   const box = el('input', { type: 'checkbox', value: String(n), checked: chosen.has(n), class: 'sr-only', id: `lb-${n}-${Math.random().toString(36).slice(2, 7)}` });
   return el('label', { class: 'chip-toggle', for: box.id }, box, el('span', {}, String(n)));
  }));
 const test = el('input', { type: 'checkbox' }); // never pre-selected
 const submit = el('button', { class: 'btn', type: 'submit' }, submitLabel);
 const form = el('form', { class: 'settings-form' },
  el('div', { class: 'grid-3' }, field('זמן מענה לשאלה (שניות)', time), field('נקודות לתשובה נכונה', points), field('בונוס מהירות מרבי', bonus)),
  el('fieldset', { class: 'chips-field' }, el('legend', {}, 'טבלת מובילות אחרי שאלה'), chips, el('small', { class: 'muted' }, 'התוצאות הסופיות מוצגות תמיד אחרי השאלה האחרונה.')),
  withTest ? el('label', { class: 'check-row' }, test, el('span', {}, el('b', {}, 'חדר בדיקה'), ' — שאלות בדיקה בלבד (לאדמין)')) : null,
  el('div', { class: 'actions' }, submit, el('button', { class: 'btn ghost small', type: 'button', onclick: () => { time.value = DEFAULTS.time_limit; points.value = DEFAULTS.points_correct; bonus.value = DEFAULTS.speed_bonus; chips.querySelectorAll('input').forEach(c => { c.checked = DEFAULTS.leaderboard_after.includes(Number(c.value)); }); } }, 'איפוס לברירת המחדל')));
 form.addEventListener('submit', async event => {
  event.preventDefault();
  const list = [...chips.querySelectorAll('input:checked')].map(c => Number(c.value)).sort((a, b) => a - b);
  const settings = { time_limit: Number(time.value), points_correct: Number(points.value), speed_bonus: Number(bonus.value), leaderboard_after: list };
  if (![settings.time_limit, settings.points_correct, settings.speed_bonus].every(Number.isInteger)) return toast('יש להזין מספרים שלמים.');
  submit.disabled = true;
  try { await onSubmit(settings, withTest && test.checked); } catch (e) { toast(e.message); } finally { submit.disabled = false; }
 });
 return form;
}

async function createRoom(settings = {}, test_mode = false) {
 const s = await api('teacher.create', { settings, ...(test_mode ? { test_mode: true } : {}) });
 location.search = `?room=${s.room_id}`;
}

// Home: a branded game gate. One click opens a room with the default settings.
async function home() {
 stop?.(); stop = null; topic = null; key = '';
 const list = el('ul', { class: 'room-list' }, el('li', { class: 'muted' }, 'טוענות…'));
 const start = el('button', { class: 'btn mega', type: 'button' }, '▶ משחק חדש');
 start.addEventListener('click', async () => { start.disabled = true; try { await createRoom(); } catch (e) { toast(e.message); start.disabled = false; } });
 const advanced = el('details', { class: 'advanced' }, el('summary', {}, '⚙ הגדרות מתקדמות'),
  el('p', { class: 'muted' }, 'לא חובה. ברירות המחדל: 30 שניות לשאלה, 1,000 נקודות לתשובה נכונה, בונוס מהירות עד 500, טבלת מובילות אחרי שאלות 3, 6 ו־9.'),
  settingsForm({}, { submitLabel: 'פתיחת חדר עם ההגדרות האלה', withTest: !!me?.is_admin, onSubmit: (settings, test) => createRoom(settings, test) }));
 clear(app).append(
  el('section', { class: 'gate' }, el('div', { class: 'gate-glow', 'aria-hidden': 'true' }),
   el('h1', { class: 'gate-title' }, el('span', { class: 'logo' }, el('span', { class: 'hit' }, 'HIT'), el('span', { class: 'or' }, 'or'), el('span', { class: 'skip' }, 'SKIP'), el('span', { class: 'q' }, '?'))),
   el('p', { class: 'gate-sub' }, 'גאוני או מיותר? אתן מחליטות.'),
   start, el('p', { class: 'muted gate-hint' }, 'החדר נפתח מיד עם קוד ו־QR להצטרפות התלמידות.'), advanced),
  el('section', { class: 'panel' }, el('h2', {}, 'החדרים האחרונים'), list));
 try {
  const { rooms } = await api('teacher.rooms');
  clear(list).append(...(rooms.length ? rooms.map(r => el('li', {},
   el('span', { class: 'room-meta' }, el('b', { class: 'code', dir: 'ltr' }, r.code), el('span', { class: 'phase-pill' }, PHASE_TEXT[r.phase]),
    el('span', { class: 'muted' }, `${r.players === 1 ? 'משתתפת אחת' : `${r.players} משתתפות`} · ${new Date(r.created_at).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}`),
    r.test_mode ? el('span', { class: 'test-pill' }, 'חדר בדיקה') : null, !r.mine ? el('span', { class: 'muted' }, '(של עובדת אחרת)') : null),
   el('a', { class: 'btn small teal', href: `?room=${r.room_id}` }, r.phase === 'finished' ? 'צפייה בתוצאות' : 'חזרה לחדר'))) : [el('li', { class: 'muted' }, 'עדיין לא נפתחו חדרים היום.')]));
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

// A phone counts as connected if the server heard from it in the last 45 s
// (phones re-sync at least every 15 s while the game tab is open).
const ONLINE_MS = 45000;
const online = (p, s) => Date.parse(s.server_now) - Date.parse(p.last_seen) < ONLINE_MS;
function manage(p) {
 return el('div', { class: 'row-actions' },
  el('button', { class: 'btn ghost small', type: 'button', title: 'החלפת כינוי לא הולם בכינוי כללי', 'aria-label': `איפוס הכינוי ${p.nickname}`, onclick: () => { if (confirm(lessonText(`להחליף את הכינוי „${p.nickname}” בכינוי כללי?`))) act('teacher.rename', { player_id: p.id }); } }, '✎ איפוס כינוי'),
  el('button', { class: 'btn danger small', type: 'button', title: 'הסרה מהחדר', 'aria-label': `הסרת ${p.nickname} מהחדר`, onclick: () => { if (confirm(lessonText(`להסיר את „${p.nickname}” מהחדר? לא ניתן יהיה לחזור מאותו מכשיר.`))) act('teacher.kick', { player_id: p.id }); } }, '✕ הסרה'));
}
// Participants table. Lobby: names and joining status only. In game: answer
// state for the open round, and the score of closed rounds only.
function playersPanel(s) {
 const lobby = s.phase === 'lobby', inRound = s.phase === 'question', showScore = !lobby;
 const players = lobby ? [...s.players_list].sort((a, b) => a.nickname.localeCompare(b.nickname, 'he')) : s.players_list;
 const connected = s.players_list.filter(p => online(p, s)).length;
 const head = el('tr', {}, el('th', { scope: 'col' }, 'שם במשחק'), el('th', { scope: 'col' }, 'מצב השתתפות'),
  lobby ? null : el('th', { scope: 'col' }, 'מצב מענה'), showScore ? el('th', { scope: 'col', class: 'num' }, 'ניקוד') : null, el('th', { scope: 'col' }, 'פעולות'));
 const rows = players.map(p => {
  const on = online(p, s);
  const answer = inRound ? (p.answered ? ['ענתה', 'ok'] : ['טרם ענתה', 'wait']) : s.phase === 'reveal' ? (p.answered ? ['ענתה', 'ok'] : ['לא ענתה', 'wait']) : ['—', ''];
  return el('tr', {},
   el('th', { scope: 'row', class: 'nm', dir: 'auto', translate: 'no' }, p.nickname),
   el('td', {}, el('span', { class: `status ${on ? 'on' : 'off'}` }, el('i', { 'aria-hidden': 'true' }), lobby ? (on ? 'הצטרפה · מחוברת' : 'הצטרפה · מנותקת') : (on ? 'מחוברת' : 'מנותקת'))),
   lobby ? null : el('td', {}, el('span', { class: `status ${answer[1]}` }, answer[1] === 'ok' ? '✓ ' : answer[1] === 'wait' ? '… ' : '', answer[0])),
   showScore ? el('td', { class: 'num' }, fmt(p.score)) : null,
   el('td', {}, el('details', { class: 'manage', 'data-player': p.id }, el('summary', {}, 'ניהול'), manage(p))));
 });
 const summary = [s.players === 1 ? 'משתתפת אחת' : `${s.players} משתתפות`, connected === 1 ? 'מחוברת אחת' : `${connected} מחוברות`];
 if (!lobby && (inRound || s.phase === 'reveal')) summary.push(`ענו ${s.answered}`);
 return el('section', { class: 'panel', id: 'players-panel' },
  el('div', { class: 'panel-head' }, el('h2', {}, 'משתתפות'), el('span', { class: 'muted' }, summary.join(' · '))),
  rows.length ? el('div', { class: 'table-wrap' }, el('table', { class: 'players-table' }, el('thead', {}, head), el('tbody', {}, rows)))
   : el('p', { class: 'muted' }, 'עדיין אין משתתפות. הציגי את ה־QR במקרן.'));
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
  const panel = app.querySelector('#players-panel');
  if (panel) { // keep any open "ניהול" menu open across live updates
   const open = new Set([...panel.querySelectorAll('details.manage[open]')].map(d => d.dataset.player));
   const next = playersPanel(s); next.querySelectorAll('details.manage').forEach(d => { if (open.has(d.dataset.player)) d.open = true; });
   panel.replaceWith(next);
  }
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
   s.current_index >= 0 ? el('span', { class: 'muted' }, `שאלה ${s.current_index + 1} מתוך ${s.total}`) : el('span', { class: 'muted' }, `${s.total} שאלות`), s.test_mode ? el('span', { class: 'test-pill' }, 'חדר בדיקה') : null),
  el('div', { class: 'actions' }, el('button', { class: 'btn teal small', type: 'button', onclick: openDisplay }, 'פתיחת מסך הקרנה'),
   el('button', { class: 'btn ghost small', type: 'button', onclick: () => { projector = true; key = ''; render(); } }, 'הקרנה מהמחשב הזה'),
   s.phase !== 'finished' ? el('button', { class: 'btn danger small', type: 'button', 'data-act': 'finish', onclick: () => { if (confirm(lessonText('לסיים את המשחק עכשיו ולהציג תוצאות?'))) act('teacher.finish'); } }, 'סיום משחק') : null,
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
  const settings = el('details', { class: 'panel advanced' }, el('summary', {}, '⚙ הגדרות מתקדמות (ניתן לשנות עד תחילת המשחק)'),
   settingsForm(s.settings, { submitLabel: 'שמירת הגדרות', onSubmit: async settings => { apply(await api('teacher.settings', { room_id: roomId, settings })); toast('ההגדרות נשמרו.'); } }));
  clear(app).append(head, main, playersPanel(s), settings);
  return;
 }
 if ((s.phase === 'question' || s.phase === 'reveal') && q) {
  const revealed = s.phase === 'reveal';
  const meta = el('div', { class: 'q-meta' }, el('span', {}, 'ענו ', el('b', { 'data-live': 'answered' }, String(s.answered)), ' מתוך ', el('span', { 'data-live': 'players' }, String(s.players))));
  if (!revealed) { roundTimer = timer(q, { onEnd: maybeAutoClose }); meta.append(roundTimer.node); }
  main.append(el('div', { class: 'grid-2 teacher-question' }, productFigure(q.product_key), el('div', { style: 'display:grid;gap:8px;align-content:start' }, meta,
   el('h2', { class: 'prompt' }, q.prompt), optionsGrid(q.options, { correct: revealed ? q.correct : null, locked: true }),
   revealed ? el('p', { class: 'explain' }, el('strong', {}, 'הסבר: '), q.explanation) : el('p', { class: 'muted' }, 'התשובה הנכונה תיחשף אחרי סגירת הסיבוב.'),
   revealed ? distribution(q.distribution, q.options, q.correct) : null,
   el('div', { class: 'control-bar' }, revealed ? actBtn(nextLabel(s), 'teacher.next') : actBtn('סיום זמן המענה וחשיפה', 'teacher.close'),
    revealed && s.current_index + 1 < s.total && !(s.settings.leaderboard_after || []).includes(s.current_index + 1) ? actBtn('הצגת טבלת מובילות', 'teacher.leaderboard', 'btn ghost') : null))));
 } else if (s.phase === 'leaderboard') {
  main.append(el('h2', {}, 'טבלת המובילות'), leaderboardList(s.leaderboard || []), el('div', { class: 'control-bar', style: 'margin-top:14px' }, actBtn(nextLabel(s), 'teacher.next')));
 } else if (s.phase === 'finished') {
  const again = el('button', { class: 'btn mega', type: 'button' }, '▶ משחק חדש');
  again.addEventListener('click', async () => { again.disabled = true; try { await createRoom(s.settings, s.test_mode && !!me?.is_admin); } catch (e) { toast(e.message); again.disabled = false; } });
  main.classList.add('finale');
  main.append(el('h2', { class: 'finale-title' }, 'המשחק הסתיים! 🎉'), podium(s.podium || []),
   el('h2', { style: 'margin-top:24px' }, 'כל התוצאות'), leaderboardList(s.players_list.map(p => ({ nickname: p.nickname, score: p.score, rank: p.rank }))),
   el('div', { class: 'actions', style: 'margin-top:20px;justify-content:center' }, again));
  setTimeout(confetti, 600);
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
  el('button', { class: 'btn ghost small', type: 'button', 'aria-label': 'מסך מלא', onclick: () => document.documentElement.requestFullscreen?.().catch(() => {}) }, '⛶'));
 clear(app).append(stage, dock);
 renderStage(stage, s, { names: s.players_list.map(p => p.nickname) });
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && roomId && state) refresh().catch(() => {}); });
boot();
