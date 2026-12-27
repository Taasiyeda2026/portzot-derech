import { hideOnRestore, leaveWorkspace, requireWorkspace, trWorkspace as L, workspaceRequest } from './research-workspace.js';

const $ = id => document.getElementById(id);
const workspace = $('card-workspace');
const entry = $('card-entry');
const form = $('product-form');
const pages = [...form.querySelectorAll('.step')];
const tabs = [...workspace.querySelectorAll('[data-tab]')];
const fields = [...form.querySelectorAll('[data-save]')];
const savedFields = { name: 'product_name', audience: 'audience', solution: 'solution', topic_fit: 'topic_fit' };
let step = 0;
let version = 0;
let groupId;
let dirty = false;
let saving;
let timer;
let view = 'overview';
function setStatus(state, message, retry = false) {
  $('save-status').dataset.state = state;
  $('save-status').textContent = message;
  $('retry-save').hidden = !retry;
}

hideOnRestore(workspace);
$('enter-card').textContent = L('הזנת קוד הקבוצה', 'إدخال رمز المجموعة');
$('leave-card').textContent = L('יציאה מהקבוצה', 'الخروج من المجموعة');
$('card-poster-link').textContent = L('מעבר לפוסטר', 'الانتقال إلى الملصق');
$('card-poster-link').href += '&lang=' + (document.documentElement.lang === 'ar' ? 'ar' : 'he');

function collect() {
  const data = {};
  for (const field of fields) {
    const key = field.name || field.id;
    if (field.type === 'radio') {
      data[key] ??= '';
      if (field.checked) data[key] = field.value;
    } else {
      data[key] = field.type === 'checkbox' ? field.checked : field.value;
    }
  }
  return data;
}

function restore(data) {
  for (const field of fields) {
    const value = data[field.name || field.id];
    if (field.type === 'checkbox') field.checked = value === true;
    else if (field.type === 'radio') field.checked = value === field.value;
    else field.value = typeof value === 'string' ? value : '';
  }
  document.dispatchEvent(new Event('product-card-restored'));
}

function show(index, scroll = false) {
  step = Math.max(0, Math.min(pages.length - 1, index));
  pages.forEach((page, i) => page.classList.toggle('active', i === step));
  tabs.forEach((tab, i) => {
    if (i === step && view === 'editor') tab.setAttribute('aria-current', 'step');
    else tab.removeAttribute('aria-current');
  });
  $('prev').disabled = $('prev').hidden = step === 0;
  $('next').textContent = step === 5 ? L('סיום', 'إنهاء') : L('לשלב הבא', 'المرحلة التالية');
  $('step-counter').textContent = L(`שלב ${step + 1} מתוך 6`, `المرحلة ${step + 1} من 6`);
  if (scroll) $('card-editor').scrollIntoView({ block: 'start' });
  updateSuggestion();
}

function updateSuggestion() {
  const unfinished = tabs.findIndex(tab => tab.dataset.complete !== 'true');
  const suggested = tabs[step]?.dataset.complete !== 'true' ? step : unfinished;
  tabs.forEach((tab, i) => tab.dataset.suggested = String(i === suggested));
  const started = tabs.some(tab => tab.dataset.started === 'true');
  $('continue-card').textContent = suggested === -1
    ? L('חזרה לתשובות', 'العودة إلى الإجابات')
    : started ? L('ממשיכות לשלב ' + (suggested + 1), 'نتابع المرحلة ' + (suggested + 1))
      : L('מתחילות לחקור', 'نبدأ البحث');
  $('continue-card').dataset.target = String(suggested === -1 ? step : suggested);
}
function setView(next, scroll = false) {
  view = next;
  workspace.dataset.view = next;
  $('card-editor').hidden = next !== 'editor';
  $('card-overview-heading').hidden = next !== 'overview';
  $('card-continue-row').hidden = next !== 'overview';
  show(step, scroll && next === 'editor');
  if (scroll && next === 'overview') workspace.scrollIntoView({ block: 'start' });
}
document.addEventListener('product-card-progress', updateSuggestion);
function schedule() {
  if (!groupId) return;
  dirty = true;
  setStatus('saving', L('שומרות…', 'جارٍ الحفظ…'));
  clearTimeout(timer);
  timer = setTimeout(() => void flush(), 500);
}

async function flush() {
  if (saving) return (await saving) ? flush() : false;
  if (!dirty) return true;
  dirty = false;
  const card = collect();
  saving = (async () => {
    try {
      const result = await workspaceRequest('portzot_card_save', { version, step, card });
      version = result.version;
      if (!dirty) setStatus('saved', L('נשמר בכרטיס הקבוצה', 'تم الحفظ في بطاقة المجموعة'));
      return true;
    } catch (error) {
      dirty = true;
      if (error.message === 'conflict') {
        setStatus('error', L('הכרטיס עודכן במכשיר אחר. השינויים כאן לא נשמרו. יש לפתוח את הכרטיס העדכני לפני המשך העריכה.', 'حُدّثت البطاقة في جهاز آخر. لم تُحفظ التغييرات هنا. افتحن البطاقة الأحدث قبل متابعة التحرير.'));
      } else {
        setStatus('error', L('השמירה נכשלה. השינויים עדיין לא נשמרו.', 'تعذّر الحفظ. لم تُحفظ التغييرات بعد.'), true);
      }
      return false;
    } finally { saving = null; }
  })();
  return saving;
}

function navigate(index) {
  const previous = step;
  setView('editor');
  show(index, true);
  if (step !== previous) schedule();
}

async function start() {
  const button = $('enter-card');
  if (button.disabled) return;
  button.disabled = true;
  $('entry-status').textContent = '';
  try {
    const { id, state } = await requireWorkspace('portzot_card_load');
    groupId = id;
    version = state.version;
    $('team_name').textContent = state.name || (state.number ? L('קבוצה ', 'المجموعة ') + state.number : '');
    $('card-members').textContent = state.members.join(', ');
    $('card-feedback').textContent = state.feedback || '';
    $('card-feedback').hidden = !state.feedback;
    $('card-topic').hidden = !state.topics?.length;
    $('card-topic-label').textContent = L('הקשר לנושא הפעילות', 'صلة الحل بموضوع النشاط') + ' · ' + (state.topics || []).join(', ');
    const previous = Object.fromEntries(Object.entries(savedFields).map(([key, field]) => [field, state.proposal?.[key] || '']));
    const product = { 'מוצר פיזי חכם':'physical', 'מוצר דיגיטלי':'digital', 'מוצר משולב':'hybrid' }[state.proposal?.product_type];
    if (product) previous.product_type = product;
    if (state.proposal?.technology) previous.tech_other = state.proposal.technology;
    restore(state.card || previous);
    show(state.step);
    setView('overview');
    document.body.classList.add('card-connected');
    setStatus('idle', L('שמירה אוטומטית לכרטיס הקבוצה', 'حفظ تلقائي في بطاقة المجموعة'));
    entry.hidden = true;
    workspace.hidden = false;
  } catch (error) {
    if (error.message !== 'cancel') $('entry-status').textContent =
      L('טעינת הכרטיס נכשלה. נסו שוב.', 'تعذّر تحميل البطاقة. حاولن مجددًا.');
  } finally { button.disabled = false; }
}

$('enter-card').addEventListener('click', start);
if (new URLSearchParams(location.search).has('groupHandoff')) void start();
tabs.forEach(tab => tab.addEventListener('click', () => navigate(Number(tab.dataset.tab))));
$('continue-card').addEventListener('click', () => navigate(Number($('continue-card').dataset.target)));
$('card-overview-back').addEventListener('click', async () => {
  clearTimeout(timer);
  if (await flush()) setView('overview', true);
});
$('prev').addEventListener('click', () => navigate(step - 1));
$('next').addEventListener('click', () => {
  if (step < 5) navigate(step + 1);
  else {
    clearTimeout(timer);
    void flush().then(ok => {
      if (ok) {
        setStatus('saved', L('כל השינויים נשמרו בכרטיס הקבוצה', 'تم الحفظ لجميع التغييرات في بطاقة المجموعة'));
        setView('overview', true);
      }
    });
  }
});
form.addEventListener('submit', event => event.preventDefault());
form.addEventListener('input', schedule);
form.addEventListener('change', schedule);
$('print').addEventListener('click', async () => { if (await flush()) window.print(); });
$('retry-save').addEventListener('click', () => { clearTimeout(timer); setStatus('saving', L('שומרות…', 'جارٍ الحفظ…')); void flush(); });
for (const link of [$('card-poster-link'), ...document.querySelectorAll('[data-course-language], .article-return a, .masthead .brand, .masthead .home')]) {
  link.addEventListener('click', async event => {
    if (!groupId) return;
    event.preventDefault();
    clearTimeout(timer);
    if (await flush()) location.assign(link.href);
  });
}
$('leave-card').addEventListener('click', async () => {
  if (await flush() || window.confirm(L('יש תשובות שלא נשמרו. לצאת בכל זאת?', 'هناك إجابات لم تُحفظ. هل تريدن الخروج؟'))) {
    clearTimeout(timer);
    workspace.hidden = true;
    form.reset();
    groupId = null;
    leaveWorkspace();
    location.reload();
  }
});
window.addEventListener('beforeunload', event => {
  if (groupId && (dirty || saving)) {
    event.preventDefault();
    event.returnValue = '';
  }
});
void start();
