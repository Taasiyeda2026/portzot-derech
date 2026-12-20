// Student phone. No account and no personal details: a nickname and a random
// device token kept for this room only. The server is the single source of
// truth; this screen renders what it says and never decides correctness.
import { api, watchRoom, el, clear, participantToken, forgetParticipant, remainingMs, timer, fmt, countUp, ApiError } from './common.js';
import { logo, productFigure, optionsGrid, leaderboardList, podium, confetti } from './views.js';
const app = document.querySelector('#app'), topbar = document.querySelector('#topbar'), scoreBox = document.querySelector('#score-box'), meNode = document.querySelector('#me'), scoreNode = document.querySelector('#score'), notice = document.querySelector('#notice');
const params = new URLSearchParams(location.search);
let code = /^\d{6}$/.test(params.get('code') || '') ? params.get('code') : (sessionStorage.getItem('hit-or-skip-code') || '');
let token = null, state = null, stop = null, topic = null, viewKey = '', roundTimer = null, sending = false, shownScore = 0, celebrated = false;

function toast(text) { notice.textContent = text; notice.hidden = !text; clearTimeout(toast.t); if (text) toast.t = setTimeout(() => { notice.hidden = true; }, 6000); }

function joinScreen(message = '') {
 viewKey = 'join'; roundTimer?.stop();
 topbar.hidden = true; scoreBox.hidden = true;
 // From a QR the code is already known: show it, don't ask to retype it.
 let fixedCode = /^\d{6}$/.test(code);
 const codeInput = el('input', { id: 'code', class: 'code-input', inputmode: 'numeric', autocomplete: 'off', maxlength: '6', pattern: '[0-9]{6}', value: code, dir: 'ltr', 'aria-label': 'קוד חדר בן 6 ספרות', required: true, placeholder: '000000' });
 const codeField = el('label', { class: 'field', hidden: fixedCode }, 'קוד חדר', codeInput);
 const codeChip = el('div', { class: 'code-chip', hidden: !fixedCode }, el('span', {}, 'חדר'), el('b', { dir: 'ltr' }, code),
  el('button', { type: 'button', class: 'link-btn', onclick: () => { fixedCode = false; codeChip.hidden = true; codeField.hidden = false; codeInput.focus(); } }, 'קוד אחר'));
 const nick = el('input', { id: 'nickname', type: 'text', maxlength: '20', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', required: true, placeholder: 'למשל: כוכבת הרילס', enterkeyhint: 'go' });
 const error = el('p', { class: 'error', role: 'alert' }, message);
 const submit = el('button', { class: 'btn mega', type: 'submit' }, 'יאללה, נכנסות! ▶');
 const form = el('form', { novalidate: true, class: 'join-form' }, codeChip, codeField,
  el('label', { class: 'field' }, 'כינוי במשחק', nick, el('small', { class: 'muted' }, 'כינוי בלבד — בלי שם מלא ובלי פרטים אישיים.')), error, submit);
 form.addEventListener('submit', async event => {
  event.preventDefault(); error.textContent = '';
  const value = codeInput.value
   .replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15))
   .replace(/\D/g, '');
  if (!/^\d{6}$/.test(value)) { error.textContent = 'יש להזין קוד בן 6 ספרות מהמסך.'; return; }
  if (!nick.value.trim()) { error.textContent = 'בחרי כינוי.'; return; }
  submit.disabled = true;
  try {
   code = value; token = participantToken(code);
   const joined = await api('participant.join', { code, nickname: nick.value }, token);
   sessionStorage.setItem('hit-or-skip-code', code);
   const roomUrl = new URL(location.href);
   roomUrl.searchParams.set('code', code);
   history.replaceState(history.state, '', roomUrl);
   apply(joined);
  } catch (e) {
   if (e.code === 'removed' || e.code === 'invalid_token') forgetParticipant(value);
   error.textContent = e.message; submit.disabled = false;
  }
 });
 clear(app).append(el('div', { class: 'join' }, el('div', { class: 'join-brand' }, logo(), el('p', { class: 'tagline' }, 'גאוני או מיותר? אתן מחליטות.')), form));
 (fixedCode ? nick : codeInput).focus({ preventScroll: true });
}

async function refresh() {
 try { const next = await api('participant.state', {}, token); apply(next); return next; }
 catch (e) {
  if (['invalid_token', 'removed'].includes(e.code)) { stop?.(); stop = null; topic = null; forgetParticipant(code); token = null; joinScreen(e.message); }
  throw e;
 }
}

function apply(next) {
 state = next;
 if (next.topic && next.topic !== topic) { topic = next.topic; stop?.(); stop = watchRoom(topic, refresh); }
 meNode.textContent = next.me?.nickname || '';
 // Lobby shows no score; name and score bar appear once the game started.
 const playing = next.phase !== 'lobby';
 topbar.hidden = !playing; scoreBox.hidden = !playing;
 const score = next.me?.score ?? 0;
 countUp(scoreNode, score, shownScore); shownScore = score;
 render();
}

function render() {
 const s = state, q = s.question, answer = s.me?.answer;
 const key = [s.phase, s.current_index, answer?.position === s.current_index ? 'answered' : '', s.players].join('|');
 if (key === viewKey) return;
 viewKey = key; roundTimer?.stop(); roundTimer = null;
 const view = el('div', { class: 'screen', style: 'flex:1' });
 if (s.phase === 'lobby') {
  view.classList.add('lobby-view');
  view.append(logo(), el('div', { class: 'joined-badge' }, '✓ הצטרפת למשחק'), el('p', { class: 'nick-big', dir: 'auto', translate: 'no' }, s.me.nickname),
   el('div', { class: 'waiting-dots', 'aria-hidden': 'true' }, el('i'), el('i'), el('i')), el('h1', {}, 'מחכות שהמשחק יתחיל'),
   el('p', { class: 'muted' }, 'שימי עין על המסך בכיתה.'), el('p', { class: 'count-pill' }, `${s.players} משתתפות בחדר`));
 } else if (s.phase === 'question' && q) {
  const mine = answer?.position === q.position ? answer.choice : null;
  const meta = el('div', { class: 'q-meta' }, el('span', {}, `שאלה ${q.position + 1} מתוך ${s.total}`));
  const closed = remainingMs(q) <= 0 || !q.open;
  const grid = optionsGrid(q.options, { chosen: mine, locked: closed, onPick: pick });
  if (closed && mine === null) grid.classList.add('timeout');
  if (mine === null && !closed) {
   roundTimer = timer(q, { onEnd: () => { grid.classList.add('locked', 'timeout'); grid.querySelectorAll('button').forEach(b => { b.disabled = true; }); status.textContent = 'הזמן נגמר ⏱'; } });
   meta.append(roundTimer.node);
  }
  const status = el('p', { class: 'received', role: 'status' }, mine !== null ? '✓ התשובה נקלטה! מחכות לחשיפה…' : closed ? 'הזמן נגמר ⏱' : '');
  view.append(productFigure(q.product_key), meta, el('h1', { class: 'prompt' }, q.prompt), grid, status);
 } else if ((s.phase === 'reveal' || s.phase === 'leaderboard') && q) {
  const mine = answer?.position === q.position ? answer : null;
  const fb = mine ? (mine.is_correct ? el('div', { class: 'feedback good' }, el('span', { class: 'icon', 'aria-hidden': 'true' }, '✓'), 'נכון!', el('span', { class: 'points' }, el('bdi', { dir: 'ltr' }, `+${fmt(mine.points)}`), ' נקודות'))
   : el('div', { class: 'feedback bad' }, el('span', { class: 'icon', 'aria-hidden': 'true' }, '✗'), 'לא הפעם', el('span', { class: 'points' }, el('bdi', { dir: 'ltr' }, '+0'), ' נקודות')))
   : el('div', { class: 'feedback none' }, el('span', { class: 'icon', 'aria-hidden': 'true' }, '⏱'), 'לא נשלחה תשובה');
  view.append(fb);
  if (s.phase === 'reveal') view.append(el('p', { class: 'explain' }, el('strong', {}, 'התשובה: '), `${q.options[q.correct]}. `, q.explanation));
  view.append(el('div', { class: 'stats' }, el('div', { class: 'stat' }, el('b', {}, fmt(s.me.score)), el('span', {}, 'הניקוד שלך')), el('div', { class: 'stat' }, el('b', { dir: 'ltr' }, `${s.me.correct}/${q.position + 1}`), el('span', {}, 'תשובות נכונות'))));
  if (s.phase === 'leaderboard') view.append(el('h2', {}, 'טבלת המובילות'), leaderboardList(s.leaderboard || [], s.me.nickname));
 } else if (s.phase === 'finished') {
  // Personal result without a place number; the top three get a celebration.
  const top = s.me.rank <= 3 && s.me.score > 0;
  view.append(el('h1', {}, top ? 'את בין המובילות! 🏆' : 'כל הכבוד! 👏'),
   el('div', { class: 'stats' }, el('div', { class: 'stat' }, el('b', {}, fmt(s.me.score)), el('span', {}, 'הניקוד שלך')),
    el('div', { class: 'stat' }, el('b', { dir: 'ltr' }, `${s.me.correct}/${s.total}`), el('span', {}, 'תשובות נכונות'))),
   el('h2', {}, 'המובילות'), podium(s.podium || []), el('p', { class: 'muted' }, 'תודה ששיחקת HIT or SKIP?'));
  if (top && !celebrated) { celebrated = true; confetti(); }
 } else {
  view.append(el('p', {}, 'מחכות לשאלה הבאה…'));
 }
 clear(app).append(view);
}

async function pick(choice, buttonNode) {
 if (sending || !state?.question) return;
 sending = true;
 const position = state.question.position;
 const grid = buttonNode.parentElement;
 grid.classList.add('locked', 'has-choice'); buttonNode.classList.add('chosen');
 grid.querySelectorAll('button').forEach(b => { b.disabled = true; });
 const status = app.querySelector('.received'); if (status) status.textContent = 'שולחות…';
 // Retries reuse the same choice: the server accepts the first answer only.
 for (let attempt = 0; attempt < 4; attempt++) {
  try {
   const result = await api('participant.answer', { position, choice }, token);
   sending = false; viewKey = ''; apply(result);
   if (result.result === 'already_answered') toast('כבר נקלטה תשובה לשאלה הזו.');
   return;
  } catch (e) {
   if (e.code === 'round_closed') { sending = false; toast(e.message); viewKey = ''; await refresh().catch(() => {}); return; }
   if (e.code !== 'offline' && e.code !== 'server_error' && e.code !== 'rate_limited') { sending = false; toast(e.message); viewKey = ''; render(); return; }
   await new Promise(r => setTimeout(r, 600 * (attempt + 1)));
  }
 }
 sending = false; toast('לא הצלחנו לשלוח. בדקי את החיבור ונסי שוב.'); viewKey = ''; render();
}

async function start() {
 token = code ? participantToken(code, false) : null;
 if (!token) return joinScreen();
 try { await refresh(); }
 catch (e) {
  if (!(e instanceof ApiError && ['invalid_token', 'removed'].includes(e.code))) joinScreen(e.message);
 }
}
// Coming back to the tab or the network: re-sync immediately.
document.addEventListener('visibilitychange', () => { if (!document.hidden && token && state) refresh().catch(() => {}); });
start();
