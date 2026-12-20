// Rendering shared by the phone, the projector and the teacher screen.
// All user-provided text (nicknames, questions) is inserted as text nodes only.
import { el, clear, OPTION_MARKS, fmt, reducedMotion, timer, qr, joinUrl } from './common.js';
import { product, productImage, productAlternateImage } from './products.js';

export const logo = () => el('span', { class: 'logo', 'aria-label': 'HIT or SKIP?' },
 el('span', { class: 'hit' }, 'HIT'), el('span', { class: 'or' }, 'or'), el('span', { class: 'skip' }, 'SKIP'), el('span', { class: 'q' }, '?'));

export function productFigure(key) {
 const info = product(key), src = productImage(key), alternate = productAlternateImage(key);
 const figure = el('figure', { class: 'product' });
 if (src) {
  const primary = el('img', { src, alt: info ? `תמונת המוצר: ${info.title}` : 'תמונת מוצר', decoding: 'async', draggable: 'false' });
  figure.append(primary);
  if (alternate) {
   // A second angle is visible without replacing the existing reels image.
   // On tap/click, the two views swap. An unavailable asset leaves the original intact.
   const second = el('img', { src: alternate, alt: '', loading: 'eager', decoding: 'async', draggable: 'false' });
   const swap = el('button', { type: 'button', class: 'product-angle', 'aria-label': 'החלפת זווית הצילום של המוצר',
    title: 'זווית נוספת', onclick: () => {
     const next = primary.src;
     primary.src = second.src;
     second.src = next;
    } }, second, el('span', { class: 'product-angle-label' }, 'זווית נוספת'));
   second.addEventListener('error', () => { swap.hidden = true; });
   figure.append(swap);
  }
 }
 if (info) figure.append(el('figcaption', {}, info.title));
 figure.style.margin = '0';
 return figure;
}

// Correct/incorrect is marked by an icon and a text tag, never by colour alone.
export function optionsGrid(options, { onPick, chosen = null, correct = null, locked = false } = {}) {
 const grid = el('div', { class: 'options' + (locked ? ' locked' : '') + (chosen !== null ? ' has-choice' : ''), role: 'group', 'aria-label': 'אפשרויות תשובה' });
 options.forEach((text, i) => {
  const mark = OPTION_MARKS[i];
  const cls = ['opt', mark.cls];
  if (chosen === i) cls.push('chosen');
  if (correct !== null) cls.push(i === correct ? 'is-correct' : 'is-wrong');
  const tags = [];
  if (correct !== null && i === correct) tags.push('✓ התשובה הנכונה');
  else if (chosen === i && correct !== null) tags.push('✗ הבחירה שלך');
  else if (chosen === i) tags.push('הבחירה שלך');
  const b = el('button', { type: 'button', class: cls.join(' '), disabled: !onPick || locked || chosen !== null || correct !== null,
   'aria-label': `${mark.name}: ${text}${tags.length ? ' — ' + tags.join(', ') : ''}`, 'aria-pressed': chosen === i ? 'true' : 'false', 'data-choice': i,
   onclick: () => onPick?.(i, b) },
  el('span', { class: 'shape', 'aria-hidden': 'true' }, mark.shape), el('span', { class: 'txt' }, text),
  tags.length ? el('span', { class: 'tag', 'aria-hidden': 'true' }, tags[0]) : null);
  grid.append(b);
 });
 return grid;
}

// Names and scores only — no place numbers. Order is the server ranking
// (score → correct answers → speed). Leaders are highlighted visually.
export function leaderboardList(entries, myNickname = null) {
 const list = el('ol', { class: 'board', 'aria-label': 'טבלת מובילות: שמות וניקוד' });
 entries.forEach((e, i) => {
  const lead = e.rank === 1 ? ' lead' : e.rank <= 3 ? ' top' : '';
  const item = el('li', { class: (e.nickname === myNickname ? 'me' : '') + lead },
   el('span', { class: 'badge', 'aria-hidden': 'true' }, e.rank === 1 ? '👑' : e.rank <= 3 ? '✦' : ''),
   el('span', { class: 'name' }, el('bdi', { translate: 'no' }, e.nickname), e.nickname === myNickname ? el('span', { class: 'you' }, ' (את)') : null),
   el('span', { class: 'pts' }, fmt(e.score)));
  item.style.animationDelay = `${i * 60}ms`;
  list.append(item);
 });
 if (!entries.length) list.append(el('li', {}, el('span'), el('span', { class: 'name' }, 'עדיין אין ניקוד'), el('span')));
 return list;
}

// Final podium: the three leaders by name and score, centre is highest.
// Shapes, height and colour carry the order; no place numbers are shown.
export function podium(entries) {
 entries = (entries || []).filter(e => e && typeof e.nickname === 'string' && e.nickname.trim());
 const icons = ['👑', '✨', '🌟'];
 const box = el('div', { class: `podium podium-${Math.min(3, entries.length)}`, role: 'list', 'aria-label': 'המובילות' });
 entries.slice(0, 3).forEach((e, i) => box.append(el('div', { class: `step p${i + 1}`, role: 'listitem', 'aria-label': `${e.nickname}, ${fmt(e.score)} נקודות` },
  el('span', { class: 'medal', 'aria-hidden': 'true' }, icons[i]), el('span', { class: 'who', dir: 'auto', translate: 'no' }, e.nickname), el('span', { class: 'pts' }, fmt(e.score)))));
 if (!entries.length) box.append(el('p', { class: 'muted' }, 'אין משתתפות להצגת תוצאות.'));
 return box;
}

export function distribution(dist = [0, 0, 0, 0], options, correct) {
 const total = Math.max(1, dist.reduce((a, b) => a + b, 0));
 const box = el('div', { class: 'dist', 'aria-label': 'התפלגות התשובות' });
 const colors = ['var(--opt-a)', 'var(--opt-b)', 'var(--opt-c)', 'var(--opt-d)'];
 dist.forEach((n, i) => {
  const bar = el('div', { class: 'bar' }); bar.style.background = colors[i]; bar.style.width = '0%';
  requestAnimationFrame(() => { bar.style.width = `${Math.round(100 * n / total)}%`; });
  box.append(el('div', { class: 'row', 'aria-label': `${OPTION_MARKS[i].name} ${options[i]}: ${n}${i === correct ? ' (נכונה)' : ''}` },
   el('span', { 'aria-hidden': 'true' }, OPTION_MARKS[i].shape + (i === correct ? '✓' : '')), el('div', { class: 'bar-track' }, bar), el('b', { class: 'dist-value' }, `${n} · ${Math.round(100 * n / total)}%`)));
 });
 return box;
}

export function confetti() {
 if (reducedMotion()) return;
 const layer = el('div', { class: 'confetti', 'aria-hidden': 'true' });
 const colors = ['#ff2e93', '#19f0e0', '#ffd23f', '#7b5cff', '#ffffff'];
 for (let i = 0; i < 80; i++) {
  const piece = el('i');
  piece.style.left = `${Math.random() * 100}%`; piece.style.background = colors[i % colors.length];
  piece.style.animationDuration = `${2.5 + Math.random() * 2.5}s`; piece.style.animationDelay = `${Math.random() * 1.5}s`;
  layer.append(piece);
 }
 document.body.append(layer);
 setTimeout(() => layer.remove(), 7000);
}

// Projector stage (also used by the teacher's single-computer projector mode).
// Takes only the public projection: no tokens, no player list, no settings.
export const playerCountLabel = n => Number(n) === 1 ? 'משתתפת אחת בחדר' : `${Number(n) || 0} משתתפות בחדר`;
let stageTimer = null, stageKey = '';
export function renderStage(root, state, { names = [] } = {}) {
 // Same phase/question: update live counters in place (no flicker, no
 // restarted animations or timer). Anything else re-renders the stage.
 const key = [state.phase, state.current_index, state.code, state.test_mode].join('|');
 if (key === stageKey && root.firstChild) {
  root.querySelectorAll('[data-live=answered]').forEach(n => { n.textContent = String(state.answered ?? 0); });
  root.querySelectorAll('[data-live=players]').forEach(n => { n.textContent = String(state.players); });
  const list = root.querySelector('[data-live=names]');
  if (list && JSON.stringify([...list.children].map(n => n.textContent)) !== JSON.stringify(names)) clear(list).append(...names.map(n => el('li', { dir: 'auto', translate: 'no' }, n)));
  root.querySelectorAll('[data-live=player-count]').forEach(n => { n.textContent = playerCountLabel(state.players); });
  return;
 }
 stageKey = key;
 stageTimer?.stop(); stageTimer = null;
 const top = el('div', { class: 'stage-top' }, logo(),
  !['lobby', 'finished'].includes(state.phase) && state.code ? el('div', { class: 'join-hint' }, 'הצטרפות: portzot-derech.org/hit-or-skip · קוד ', el('b', {}, state.code)) : el('span'),
  state.test_mode ? el('span', { class: 'test-pill' }, 'חדר בדיקה') : null);
 const body = el('div', { class: 'stage-body' });
 const q = state.question;
 if (state.phase === 'lobby') {
  const code = el('div', { class: 'qr' });
  body.append(el('div', { class: 'lobby' }, code, el('div', { class: 'lobby-info' },
   el('div', { class: 'tagline' }, 'גאוני או מיותר? אתן מחליטות.'),
   el('div', { class: 'join-instruction' }, 'סרקו את הקוד או היכנסו לכתובת', el('bdi', { class: 'join-address' }, 'portzot-derech.org/hit-or-skip')), el('div', { class: 'big-code' }, state.code),
   el('div', { class: 'count', 'data-live': 'player-count' }, playerCountLabel(state.players)),
   el('ul', { class: 'names', 'aria-label': 'משתתפות שהצטרפו', 'data-live': 'names' }, names.map(n => el('li', { dir: 'auto', translate: 'no' }, n))))));
  qr(code, joinUrl(state.code));
 } else if ((state.phase === 'question' || state.phase === 'reveal') && q) {
  const revealed = state.phase === 'reveal';
  stageTimer = revealed ? null : timer(q);
  const side = el('div', { class: 'question-side' },
   el('div', { class: 'q-meta' }, el('span', {}, `שאלה ${q.position + 1} מתוך ${state.total}`),
    revealed ? el('span', { class: 'answered' }, 'ענו ', el('b', {}, String(state.answered)), ' מתוך ', el('span', { 'data-live': 'players' }, String(state.players))) : stageTimer.node),
   el('h1', { class: 'prompt', style: 'text-align:start' }, q.prompt),
   optionsGrid(q.options, { correct: revealed ? q.correct : null, locked: true }),
   revealed ? el('div', { class: 'explain' }, el('strong', {}, 'למה? '), q.explanation) : el('div', { class: 'answered' }, 'ענו ', el('b', { 'data-live': 'answered' }, String(state.answered ?? 0)), ' מתוך ', el('span', { 'data-live': 'players' }, String(state.players))),
   revealed ? distribution(q.distribution, q.options, q.correct) : null);
  body.append(el('div', { class: 'q-layout' }, productFigure(q.product_key), side));
 } else if (state.phase === 'leaderboard') {
  body.append(el('h1', {}, 'טבלת המובילות'), leaderboardList(state.leaderboard || []));
 } else if (state.phase === 'finished') {
  body.append(el('h1', {}, (state.podium || []).length === 1 ? 'והמנצחת היא…' : 'והמנצחות הן…'), podium(state.podium || []), ...((state.leaderboard || []).length > 3 ? [leaderboardList(state.leaderboard.slice(3))] : []));
  setTimeout(confetti, 900);
 } else {
  body.append(el('div', { class: 'intro' }, logo(), el('p', { class: 'tagline' }, 'גאוני או מיותר? אתן מחליטות.')));
 }
 clear(root).append(el('div', { class: `stage stage-${state.phase}` }, top, body));
}
