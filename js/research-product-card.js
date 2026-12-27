import { hideOnRestore, leaveWorkspace, requireWorkspace, trWorkspace as L, workspaceRequest } from './research-workspace.js';
import {
  RESEARCH_SPACE,
  languageOf,
  mergeAnswers,
  researchProgress,
  resolveStageId,
  stageIndex,
} from './research-space-config.js';

const $ = id => document.getElementById(id);
const workspace = $('card-workspace');
const entry = $('card-entry');
const form = $('product-form');
const savedFields = { name: 'product_name', audience: 'audience', solution: 'solution', topic_fit: 'topic_fit' };
const stageIds = RESEARCH_SPACE.stages.map(stage => stage.id);
let stageId = stageIds[0];
let version = 0;
let groupId;
let retained = {};
let groupName = '';
let proposal = {};
let rosterDirty = false;
let dirty = false;
let saving;
let timer;
let view = 'overview';

function pages() {
  return stageIds.map(id => form.querySelector(`[data-stage-id="${id}"]`)).filter(Boolean);
}
function paintStageNumbers() {
  const lang = languageOf();
  tabs().forEach(tab => {
    const index = stageIndex(tab.dataset.stageId);
    const label = tab.querySelector('.step-no');
    if (label && index >= 0) label.textContent = lang === 'ar' ? 'المرحلة ' + (index + 1) : 'שלב ' + (index + 1);
  });
}
function tabs() {
  return [...workspace.querySelectorAll('[data-stage-id]')].filter(tab => tab.classList.contains('step-tab'));
}
function fields() {
  return [...form.querySelectorAll('[data-save]')];
}
function currentIndex() {
  const index = stageIndex(stageId);
  return index < 0 ? 0 : index;
}

function setStatus(state, message, retry = false) {
  $('save-status').dataset.state = state;
  $('save-status').textContent = message;
  $('retry-save').hidden = !retry;
}

hideOnRestore(workspace);
$('enter-card').textContent = L('הזנת קוד הקבוצה', 'إدخال رمز المجموعة');
$('leave-card').textContent = L('יציאה מהקבוצה', 'الخروج من المجموعة');
document.title = RESEARCH_SPACE.title[languageOf()];
paintStageNumbers();

function collect() {
  const data = { ...retained };
  for (const field of fields()) {
    const key = field.dataset.questionId || field.name || field.id;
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
  const card = data && typeof data === 'object' ? data : {};
  const known = new Set(fields().map(field => field.dataset.questionId || field.name || field.id));
  retained = Object.fromEntries(Object.entries(card).filter(([key]) => !known.has(key)));
  for (const field of fields()) {
    const value = card[field.dataset.questionId || field.name || field.id];
    if (field.type === 'checkbox') field.checked = value === true;
    else if (field.type === 'radio') field.checked = value === field.value;
    else field.value = typeof value === 'string' ? value : '';
  }
  document.dispatchEvent(new Event('product-card-restored'));
}

function show(nextId, scroll = false) {
  stageId = stageIds.includes(nextId) ? nextId : stageIds[0];
  const index = currentIndex();
  pages().forEach(page => page.classList.toggle('active', page.dataset.stageId === stageId));
  tabs().forEach(tab => {
    if (tab.dataset.stageId === stageId && view === 'editor') tab.setAttribute('aria-current', 'step');
    else tab.removeAttribute('aria-current');
  });
  $('prev').disabled = $('prev').hidden = index === 0;
  $('next').textContent = index === stageIds.length - 1
    ? L('חזרה למרחב החקר', 'العودة إلى مساحة البحث')
    : L('לשלב הבא', 'المرحلة التالية');
  $('step-counter').textContent = L(
    `שלב ${index + 1} מתוך ${stageIds.length}`,
    `المرحلة ${index + 1} من ${stageIds.length}`,
  );
  if (scroll) $('card-editor').scrollIntoView({ block: 'start' });
  updateSuggestion();
}

function updateSuggestion() {
  const progress = researchProgress(collect());
  const suggested = progress.suggested;
  tabs().forEach(tab => {
    const status = progress.stages.find(stage => stage.id === tab.dataset.stageId)?.status || 'not_started';
    tab.dataset.status = status;
    tab.dataset.complete = String(status === 'completed');
    tab.dataset.started = String(status !== 'not_started');
    tab.dataset.suggested = String(tab.dataset.stageId === suggested && progress.counts.completed < progress.total);
  });
  const started = progress.counts.completed + progress.counts.in_progress > 0;
  const suggestedIndex = stageIndex(suggested);
  $('continue-card').textContent = progress.counts.completed === progress.total
    ? L('חזרה לתשובות', 'العودة إلى الإجابات')
    : started ? L('ממשיכות לשלב ' + (suggestedIndex + 1), 'نتابع المرحلة ' + (suggestedIndex + 1))
      : L('מתחילות לחקור', 'نبدأ البحث');
  $('continue-card').dataset.target = progress.counts.completed === progress.total ? stageId : suggested;
}

function setView(next, scroll = false) {
  view = next;
  workspace.dataset.view = next;
  $('card-editor').hidden = next !== 'editor';
  $('card-overview-heading').hidden = next !== 'overview';
  $('card-continue-row').hidden = next !== 'overview';
  show(stageId, scroll && next === 'editor');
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
  if (!dirty && !rosterDirty) return true;
  saving = (async () => {
    await Promise.resolve();
    try {
      if (dirty) {
        dirty = false;
        const card = collect();
        try {
          const result = await workspaceRequest('portzot_card_save', {
            version, step: currentIndex(), stage: stageId, card,
          });
          version = result.version;
          proposal = result.proposal || proposal;
          retained = mergeAnswers(retained, card);
        } catch (error) { dirty = true; throw error; }
      }
      if (rosterDirty) {
        const value = $('card-members').value;
        const members = value.split(/\r?\n/).map(name => name.trim()).filter(Boolean);
        if (members.length < 1 || members.length > 8 || members.some(name => name.length > 80)) {
          throw Error('members');
        }
        const result = await workspaceRequest('save', { version, name: groupName, members, proposal });
        version = result.version;
        proposal = result.proposal || proposal;
        if ($('card-members').value === value) {
          rosterDirty = false;
          $('card-members').value = (result.members || members).join('\n');
        }
      }
      if (!dirty && !rosterDirty) setStatus('saved', L('נשמר במרחב החקר של הקבוצה', 'تم الحفظ في مساحة بحث المجموعة'));
      return true;
    } catch (error) {
      if (error.message === 'members') {
        setStatus('error', L('יש להזין 1–8 שמות, שם בכל שורה (עד 80 תווים).', 'أدخلن من اسم واحد إلى 8 أسماء، اسم في كل سطر (حتى 80 حرفًا).'));
      } else if (error.message === 'conflict') {
        setStatus('error', L('המרחב עודכן במכשיר אחר. השינויים כאן לא נשמרו. יש לפתוח את הגרסה העדכנית לפני המשך העריכה.', 'تم تحديث المساحة في جهاز آخر. لم تُحفظ التغييرات هنا. افتحن النسخة الأحدث قبل متابعة التحرير.'));
      } else {
        setStatus('error', L('השמירה נכשלה. השינויים עדיין לא נשמרו.', 'تعذّر الحفظ. لم تُحفظ التغييرات بعد.'), true);
      }
      return false;
    } finally { saving = null; }
  })();
  const ok = await saving;
  return ok && (dirty || rosterDirty ? flush() : true);
}

async function navigate(nextId) {
  if (rosterDirty && !(await flush())) return;
  const previous = stageId;
  setView('editor');
  show(nextId, true);
  if (stageId !== previous) schedule();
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
    groupName = state.name || '';
    proposal = state.proposal || {};
    rosterDirty = false;
    $('card-members').value = (state.members || []).join('\n');
    $('card-feedback').textContent = state.feedback || '';
    $('card-feedback').hidden = !state.feedback;
    $('card-topic').hidden = !state.topics?.length;
    $('card-topic-label').textContent = L('הקשר לנושא הפעילות', 'صلة الحل بموضوع النشاط') + ' · ' + (state.topics || []).join(', ');
    const previous = Object.fromEntries(Object.entries(savedFields).map(([key, field]) => [field, state.proposal?.[key] || '']));
    const product = { 'מוצר פיזי חכם': 'physical', 'מוצר דיגיטלי': 'digital', 'מוצר משולב': 'hybrid' }[state.proposal?.product_type];
    if (product) previous.product_type = product;
    if (state.proposal?.technology) previous.tech_other = state.proposal.technology;
    restore(state.card || previous);
    stageId = resolveStageId(state.stage, state.step);
    setView('overview');
    document.body.classList.add('card-connected');
    setStatus('idle', L('שמירה אוטומטית למרחב החקר', 'حفظ تلقائي في مساحة البحث'));
    entry.hidden = true;
    workspace.hidden = false;
  } catch (error) {
    if (error.message !== 'cancel') $('entry-status').textContent =
      L('טעינת מרחב החקר נכשלה. נסו שוב.', 'تعذّر تحميل مساحة البحث. حاولن مجددًا.');
  } finally { button.disabled = false; }
}

$('enter-card').addEventListener('click', start);
if (new URLSearchParams(location.search).has('groupHandoff')) void start();
tabs().forEach(tab => tab.addEventListener('click', () => navigate(tab.dataset.stageId)));
$('continue-card').addEventListener('click', () => navigate($('continue-card').dataset.target));
$('card-overview-back').addEventListener('click', async () => {
  clearTimeout(timer);
  if (await flush()) setView('overview', true);
});
$('prev').addEventListener('click', () => navigate(stageIds[currentIndex() - 1]));
$('next').addEventListener('click', () => {
  if (currentIndex() < stageIds.length - 1) navigate(stageIds[currentIndex() + 1]);
  else {
    clearTimeout(timer);
    void flush().then(ok => {
      if (ok) {
        setStatus('saved', L('כל השינויים נשמרו במרחב החקר', 'تم حفظ جميع التغييرات في مساحة البحث'));
        setView('overview', true);
      }
    });
  }
});
form.addEventListener('submit', event => event.preventDefault());
form.addEventListener('input', schedule);
form.addEventListener('change', schedule);
$('card-members').addEventListener('input', () => {
  rosterDirty = true;
  setStatus('idle', L('שמות המשתתפות טרם נשמרו', 'لم تُحفظ أسماء المشاركات بعد'));
});
$('card-roster').addEventListener('submit', async event => {
  event.preventDefault();
  if (!groupId) return;
  if (!dirty && !rosterDirty && !saving) { setStatus('saved', L('השמות נשמרו', 'تم حفظ الأسماء')); return; }
  clearTimeout(timer);
  setStatus('saving', L('שומרות…', 'جارٍ الحفظ…'));
  await flush();
});
$('retry-save').addEventListener('click', () => { clearTimeout(timer); setStatus('saving', L('שומרות…', 'جارٍ الحفظ…')); void flush(); });
for (const link of [...document.querySelectorAll('[data-course-language], .article-return a, .masthead .brand, .masthead .home')]) {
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
    retained = {};
    leaveWorkspace();
    location.reload();
  }
});
window.addEventListener('beforeunload', event => {
  if (groupId && (dirty || rosterDirty || saving)) {
    event.preventDefault();
    event.returnValue = '';
  }
});
void start();
