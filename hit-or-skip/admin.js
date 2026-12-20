// Question bank — admin (dashboard role "admin") only, enforced on the server.
// Running games use a snapshot, so edits here never change a game in progress.
import { lessonText } from '../js/lesson-six-language.js';
import { api, el, clear, dashboardLogin, hasStaffSession, signOut, OPTION_MARKS } from './common.js';
import { PRODUCTS, product, productImage } from './products.js';
const app = document.querySelector('#app'), notice = document.querySelector('#notice');
const PROBLEMS = { product: 'חסר מוצר', prompt: 'חסר נוסח שאלה', options: 'נדרשות ארבע תשובות שונות', correct: 'לא סומנה תשובה נכונה', explanation: 'חסר הסבר', time_limit: 'זמן מענה לא תקין' };
let questions = [];
function toast(text) { notice.textContent = text; notice.hidden = !text; clearTimeout(toast.t); if (text) toast.t = setTimeout(() => { notice.hidden = true; }, 7000); }

function login(message = 'ניהול מאגר השאלות מיועד למנהלות מערכת בלבד.') {
 const go = el('button', { class: 'btn', type: 'button' }, 'כניסה דרך דשבורד תעשיידע');
 go.addEventListener('click', async () => { go.disabled = true; try { await dashboardLogin(); await boot(); } catch (e) { toast(e.message); go.disabled = false; } });
 clear(app).append(el('section', { class: 'panel', style: 'max-width:560px;margin:8vh auto;text-align:center;display:grid;gap:16px' }, el('h1', { style: 'margin:0' }, 'מאגר השאלות'), el('p', {}, message), go));
}
async function boot() {
 if (!hasStaffSession()) return login();
 try {
  const me = await api('teacher.me');
  document.querySelector('#who').textContent = me.name || '';
  if (!me.is_admin) return clear(app).append(el('section', { class: 'panel' }, el('h1', {}, 'אין הרשאה'), el('p', {}, 'רק מנהלת מערכת יכולה לערוך את מאגר השאלות. אפשר לנהל משחקים ממסך המדריכה.'), el('a', { class: 'btn ghost', href: 'teacher.html' }, 'למסך המדריכה')));
  await load();
 } catch (e) { if (e.status === 401) { signOut(); return login('ההתחברות הסתיימה. יש להתחבר שוב.'); } login(e.message); }
}
async function load() { questions = (await api('admin.questions')).questions; list(); }

function list() {
 const active = questions.filter(q => q.status === 'active' && !q.test_only && !q.problem).length;
 const rows = questions.map(q => el('li', {},
  el('span', { style: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap' }, el('b', {}, `#${q.sort_order}`), el('span', {}, product(q.product_key)?.title || q.product_key),
   el('span', { class: 'muted' }, q.prompt || '(ללא נוסח)'), el('span', { class: q.status === 'active' ? 'phase-pill' : 'muted' }, q.status === 'active' ? 'פעילה' : 'טיוטה'),
   q.test_only ? el('span', { class: 'test-pill' }, 'שאלת בדיקה') : null, q.problem ? el('span', { class: 'error', style: 'padding:2px 8px' }, PROBLEMS[q.problem] || q.problem) : null),
  el('span', { class: 'actions' }, el('button', { class: 'btn small teal', type: 'button', onclick: () => edit(q) }, 'עריכה'),
   el('button', { class: 'btn small danger', type: 'button', onclick: () => remove(q) }, 'מחיקה'))));
 clear(app).append(el('section', { class: 'panel' }, el('div', { class: 'actions', style: 'justify-content:space-between' },
  el('div', {}, el('h2', { style: 'margin:0' }, 'מאגר השאלות'), el('p', { class: 'muted', style: 'margin:4px 0 0' }, `${active} שאלות פעילות רשמיות ייכנסו לחדר חדש, לפי סדר ההופעה. שאלות בדיקה נכנסות רק לחדרי בדיקה (אדמין).`)),
  el('button', { class: 'btn', type: 'button', onclick: () => edit(null) }, '+ שאלה חדשה')),
  el('ul', { class: 'room-list', style: 'margin-top:16px' }, rows.length ? rows : [el('li', { class: 'muted' }, 'המאגר ריק. התוכן הפדגוגי המאושר יוזן כאן.')])));
}

async function remove(q) {
 if (!confirm(lessonText('למחוק את השאלה מהמאגר? משחקים שכבר נפתחו לא יושפעו.'))) return;
 try { await api('admin.delete', { id: q.id }); await load(); toast('השאלה נמחקה.'); } catch (e) { toast(e.message); }
}

function edit(q) {
 q ||= { product_key: PRODUCTS[0].key, prompt: '', options: ['', '', '', ''], correct: null, explanation: '', time_limit: null, sort_order: (questions.at(-1)?.sort_order ?? 0) + 1, status: 'draft', test_only: false };
 const preview = el('img', { alt: '', style: 'width:160px;border-radius:12px;aspect-ratio:4/5;object-fit:cover;background:#000' });
 const productSel = el('select', { onchange: () => { preview.src = productImage(productSel.value); preview.alt = product(productSel.value).title; } }, PRODUCTS.map(p => el('option', { value: p.key }, `${p.title} (${p.key}.webp)`)));
 productSel.value = q.product_key; preview.src = productImage(q.product_key); preview.alt = product(q.product_key)?.title || '';
 const prompt = el('textarea', { maxlength: '300', value: q.prompt });
 const options = q.options.map((o, i) => el('input', { type: 'text', maxlength: '80', value: o, 'aria-label': `תשובה ${OPTION_MARKS[i].name}` }));
 const radios = options.map((_, i) => el('input', { type: 'radio', name: 'correct', value: String(i), checked: q.correct === i, 'aria-label': `תשובה ${OPTION_MARKS[i].name} היא הנכונה` }));
 const explanation = el('textarea', { maxlength: '600', value: q.explanation });
 const time = el('input', { type: 'number', min: '5', max: '120', value: q.time_limit ?? '', placeholder: 'ברירת המחדל של החדר' });
 const order = el('input', { type: 'number', value: q.sort_order });
 const status = el('select', {}, el('option', { value: 'draft' }, 'טיוטה'), el('option', { value: 'active' }, 'פעילה')); status.value = q.status;
 const test = el('input', { type: 'checkbox', checked: q.test_only });
 const error = el('p', { class: 'error', role: 'alert' });
 const save = el('button', { class: 'btn', type: 'submit' }, 'שמירה');
 const form = el('form', { class: 'panel', style: 'display:grid;gap:14px' },
  el('h2', {}, q.id ? 'עריכת שאלה' : 'שאלה חדשה'),
  el('div', { style: 'display:flex;gap:16px;flex-wrap:wrap;align-items:end' }, preview, el('label', { class: 'field', style: 'flex:1;min-width:220px' }, 'מוצר מתוך מאגר הרילס', productSel)),
  el('label', { class: 'field' }, 'נוסח השאלה', prompt),
  el('fieldset', { style: 'border:1px solid var(--line);border-radius:12px;display:grid;gap:10px' }, el('legend', {}, 'ארבע תשובות — סמני את הנכונה'),
   options.map((input, i) => el('div', { style: 'display:grid;grid-template-columns:auto auto 1fr;gap:10px;align-items:center' }, radios[i], el('span', { 'aria-hidden': 'true', style: 'font-size:22px' }, OPTION_MARKS[i].shape), input))),
  el('label', { class: 'field' }, 'הסבר פדגוגי (מוצג אחרי החשיפה)', explanation),
  el('div', { class: 'grid-4' }, el('label', { class: 'field' }, 'זמן מענה (שניות)', time), el('label', { class: 'field' }, 'סדר הופעה', order), el('label', { class: 'field' }, 'סטטוס', status),
   el('label', { class: 'field', style: 'grid-template-columns:auto 1fr;align-items:center' }, test, 'שאלת בדיקה — תופיע רק בחדר בדיקה')),
  error, el('div', { class: 'actions' }, save, el('button', { class: 'btn ghost', type: 'button', onclick: list }, 'ביטול')));
 form.addEventListener('submit', async event => {
  event.preventDefault(); error.textContent = '';
  const checked = radios.findIndex(r => r.checked);
  const payload = { ...(q.id ? { id: q.id } : {}), product_key: productSel.value, prompt: prompt.value.trim(), options: options.map(o => o.value.trim()),
   correct: checked >= 0 ? checked : null, explanation: explanation.value.trim(), time_limit: time.value ? Number(time.value) : null,
   sort_order: Number(order.value) || 0, status: status.value, test_only: test.checked };
  if (payload.status === 'active') {
   const problems = [];
   if (!payload.prompt) problems.push(PROBLEMS.prompt);
   if (payload.options.some(o => !o) || new Set(payload.options.map(o => o.toLowerCase())).size !== 4) problems.push(PROBLEMS.options);
   if (payload.correct === null) problems.push(PROBLEMS.correct);
   if (!payload.explanation) problems.push(PROBLEMS.explanation);
   if (problems.length) { error.textContent = 'לא ניתן להפעיל: ' + problems.join(' · ') + '. אפשר לשמור כטיוטה.'; return; }
  }
  save.disabled = true;
  try { await api('admin.save', { question: payload }); await load(); toast('השאלה נשמרה.'); }
  catch (e) { error.textContent = e.message; save.disabled = false; }
 });
 clear(app).append(form);
 prompt.focus();
}
boot();
