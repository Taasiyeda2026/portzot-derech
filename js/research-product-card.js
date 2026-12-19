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
    if (i === step) tab.setAttribute('aria-current', 'step');
    else tab.removeAttribute('aria-current');
  });
  $('prev').disabled = step === 0;
  $('next').textContent = step === 5 ? L('סיימנו – שמירת הכרטיס', 'إنهاء وحفظ البطاقة') : L('לשלב הבא', 'المرحلة التالية');
  $('step-counter').textContent = L(`שלב ${step + 1} מתוך 6`, `المرحلة ${step + 1} من 6`);
  if (scroll) workspace.querySelector('.progress').scrollIntoView({ block: 'start' });
}

function schedule() {
  if (!groupId) return;
  dirty = true;
  $('save-status').textContent = L('שומרות…', 'جارٍ الحفظ…');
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
      if (!dirty) $('save-status').textContent = L('נשמר בכרטיס הקבוצה', 'تم الحفظ في بطاقة المجموعة');
      return true;
    } catch (error) {
      dirty = true;
      $('save-status').textContent = error.message === 'conflict'
        ? L('הכרטיס עודכן בחלון אחר. הורידו גיבוי או טענו מחדש לפני העריכה.', 'حُدّثت البطاقة في نافذة أخرى. نزّلن نسخة احتياطية أو أعدن التحميل قبل التحرير.')
        : L('השמירה נכשלה. נסו לשמור שוב או הורידו גיבוי.', 'تعذّر الحفظ. حاولن مجددًا أو نزّلن نسخة احتياطية.');
      return false;
    } finally { saving = null; }
  })();
  return saving;
}

function navigate(index) {
  const previous = step;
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
    $('team_name').value = state.name || (state.number ? L('קבוצה ', 'المجموعة ') + state.number : '');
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
    $('save-status').textContent = L('שמירה אוטומטית לכרטיס הקבוצה', 'حفظ تلقائي في بطاقة المجموعة');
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
$('prev').addEventListener('click', () => navigate(step - 1));
$('next').addEventListener('click', () => {
  if (step < 5) navigate(step + 1);
  else { dirty = true; void flush(); }
});
form.addEventListener('submit', event => event.preventDefault());
form.addEventListener('input', schedule);
form.addEventListener('change', schedule);
$('print').addEventListener('click', async () => { if (await flush()) window.print(); });
$('download').addEventListener('click', () => {
  const backup = { kind: 'portzot-product-spec', version: 1, step, data: collect() };
  const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'כרטיס-אפיון-פורצות-דרך.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
$('upload').addEventListener('click', () => $('backup-file').click());
$('backup-file').addEventListener('change', async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (file.size > 160000) throw Error('invalid');
    const backup = JSON.parse(await file.text());
    if (backup?.kind !== 'portzot-product-spec' || backup.version !== 1 ||
      !backup.data || typeof backup.data !== 'object' || Array.isArray(backup.data)) throw Error('invalid');
    if (!window.confirm(L('להחליף את התשובות של הקבוצה המחוברת בתוכן הגיבוי?', 'هل تريدن استبدال إجابات المجموعة الحالية بالنسخة الاحتياطية؟'))) return;
    restore(backup.data);
    show(Number.isInteger(backup.step) ? backup.step : 0, true);
    schedule();
  } catch {
    $('save-status').textContent = L('קובץ הגיבוי אינו מתאים.', 'ملف النسخة الاحتياطية غير مناسب.');
  } finally { event.target.value = ''; }
});
for (const link of [$('card-poster-link'), ...document.querySelectorAll('[data-course-language], .article-return a')]) {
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
