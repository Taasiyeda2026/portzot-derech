import { installJourney } from './journey-view.js';
import { unresolved } from './journey-model.js';
let journey;
import { hideOnRestore, leaveWorkspace, requireWorkspace, trWorkspace as L, workspaceRequest } from './research-workspace.js';
import {
  RESEARCH_SPACE,
  decisionReady,
  languageOf,
  mergeAnswers,
  pendingFields,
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
const editableStages = RESEARCH_SPACE.stages.filter(stage => !stage.placeholder).map(stage => stage.id);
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
const guidedKeys = ["audience","type_reason","essential_1","essential_2","essential_3","friction_type","friction_detail","friction_fix","input_data","processing","output_data","tech_to_check","unique_value"];
let guidedBaseline = {};
let flowVisible = 4;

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

const ROSTER_MAX = 8;

function rosterInputs() {
  return [...$('card-members').querySelectorAll('input')];
}
function rosterValues() {
  return rosterInputs().map(input => input.value);
}
function renderRoster(names) {
  const list = names.length ? names.slice() : [''];
  const host = $('card-members');
  host.replaceChildren();
  list.forEach((name, index) => {
    const item = document.createElement('div');
    item.className = 'card-roster__item';
    const head = document.createElement('div');
    head.className = 'card-roster__head';
    const label = document.createElement('label');
    const id = 'card-member-' + (index + 1);
    label.htmlFor = id;
    label.textContent = L('משתתפת ' + (index + 1), 'مشاركة ' + (index + 1));
    head.append(label);
    if (list.length > 1) {
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'card-roster__remove';
      remove.dataset.remove = String(index);
      remove.setAttribute('aria-label', L('הסרת משתתפת ' + (index + 1), 'إزالة المشاركة ' + (index + 1)));
      remove.textContent = '×';
      head.append(remove);
    }
    const input = document.createElement('input');
    input.id = id;
    input.type = 'text';
    input.maxLength = 80;
    input.autocomplete = 'off';
    input.value = typeof name === 'string' ? name : '';
    item.append(head, input);
    host.append(item);
  });
  $('add-member').hidden = list.length >= ROSTER_MAX;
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

function guidedControls(key) {
  return [...form.querySelectorAll('[data-choice-for="' + key + '"]')];
}
function guidedSelection(key) {
  return guidedControls(key).filter(el => el.tagName === 'SELECT' ? el.value : el.checked).map(el => el.value);
}
function flowStepLabel(n) {
  const description = $('flow_' + n)?.value.trim() || '';
  const number = L('שלב ' + n, 'الخطوة ' + n);
  return description ? number + ' – ' + description : number;
}
function flowSelectionSignature(choices) {
  return JSON.stringify(choices.map(n => [$('flow_' + n)?.value || '', n]));
}
function refreshFlow() {
  for (let n = 1; n <= 6; n++) {
    const field = form.querySelector('[data-flow-step="' + n + '"]');
    const option = form.querySelector('[data-flow-option="' + n + '"]');
    if (field) field.hidden = n > flowVisible;
    if (option) {
      const filled = !!$('flow_' + n)?.value.trim();
      option.hidden = !filled;
      option.querySelector('span').textContent = flowStepLabel(n);
    }
  }
  $('add-flow-step').hidden = flowVisible >= 6;
  $('flow-friction-empty').hidden = [1,2,3,4,5,6].some(n => $('flow_' + n)?.value.trim());
}
function refreshOtherDetails() {
  for (const panel of form.querySelectorAll('[data-other-detail]')) {
    const key = panel.dataset.otherDetail;
    // Keep existing free-text answers visible, even if they predate guided choices.
    panel.hidden = !guidedSelection(key).includes('other') && !panel.querySelector('[data-save]')?.value.trim();
  }
}
function guidedLabel(key, value) {
  if (key === 'friction_detail') return flowStepLabel(value);
  const el = guidedControls(key).find(el => el.tagName === 'SELECT' || el.value === value);
  return el?.tagName === 'SELECT' ? [...el.options].find(option => option.value === value)?.textContent.trim() || value
    : el?.closest('label')?.textContent.trim() || value;
}
function appendGuided(data) {
  for (const key of guidedKeys) {
    const baseline = guidedBaseline[key] || { choices: [], detail: '', value: '' };
    const choices = guidedSelection(key);
    const detail = $(key)?.value || '';
    const unchanged = detail === baseline.detail && JSON.stringify(choices) === JSON.stringify(baseline.choices)
      && (key !== 'friction_detail' || flowSelectionSignature(choices) === baseline.flowSignature);
    const labels = choices.filter(value => value !== 'other' || detail.trim()).map(value => guidedLabel(key, value));
    if (key === 'friction_type') data[key] = choices[0] || '';
    else if (unchanged) data[key] = baseline.value;
    else if (key.startsWith('essential_') && !detail.trim()) data[key] = '';
    else data[key] = [...labels, detail.trim()].filter(Boolean).join(' — ');
    if (!unchanged || Object.hasOwn(retained, key + '_choices') || Object.hasOwn(retained, key + '_detail')) {
      data[key + '_choices'] = choices.join('|');
      if (key !== 'friction_type') data[key + '_detail'] = detail;
    }
  }
  return data;
}
function restoreGuided(card) {
  guidedBaseline = {};
  for (const key of guidedKeys) {
    const controls = guidedControls(key);
    const raw = typeof card[key] === 'string' ? card[key] : '';
    const choices = typeof card[key + '_choices'] === 'string' ? card[key + '_choices'].split('|').filter(Boolean)
      : key === 'friction_type' && raw ? [raw] : [];
    const detail = key === 'friction_type' ? '' : typeof card[key + '_detail'] === 'string' ? card[key + '_detail'] : raw;
    controls.forEach(el => {
      if (el.tagName === 'SELECT') el.value = choices[0] || '';
      else el.checked = choices.includes(el.value);
    });
    if ($(key)) $(key).value = detail;
    guidedBaseline[key] = { choices: guidedSelection(key), detail, value: raw, flowSignature: key === 'friction_detail' ? flowSelectionSignature(guidedSelection(key)) : undefined };
  }
}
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
  if (data.decision_change !== 'refine') data.decision_change_note = '';
  return appendGuided(data);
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
  restoreGuided(card);
  flowVisible = $('flow_6').value.trim() ? 6 : $('flow_5').value.trim() ? 5 : 4;
  refreshFlow();
  refreshOtherDetails();
  refreshDecision();
  document.dispatchEvent(new Event('product-card-restored'));
}

function refreshDecision() {
  const change = form.querySelector('[name="decision_change"]:checked')?.value;
  const decision = form.querySelector('[name="team_decision"]:checked')?.value;
  $('decision-change-panel').hidden = change !== 'refine';
  $('decision_change_note').toggleAttribute('data-required', change === 'refine');
  $('decision-no-go-hint').hidden = decision !== 'no_go';
  $('next').disabled = stageId === 'decision' && !decisionReady(collect());
}

function show(nextId, scroll = false) {
  stageId = editableStages.includes(nextId) ? nextId : (nextId === 'visualization' ? 'decision' : stageIds[0]);
  const index = currentIndex();
  pages().forEach(page => page.classList.toggle('active', page.dataset.stageId === stageId));
  tabs().forEach(tab => {
    if (tab.dataset.stageId === stageId && view === 'editor') tab.setAttribute('aria-current', 'step');
    else tab.removeAttribute('aria-current');
  });
  $('prev').disabled = $('prev').hidden = index === 0;
  $('next').textContent = stageId === 'decision'
    ? L('שמירת ההחלטה וחזרה למרחב החקר', 'حفظ القرار والعودة إلى مساحة البحث')
    : stageId === 'review' ? L('לישיבת ההכרעה', 'إلى اجتماع اتخاذ القرار')
    : L('לשלב הבא', 'المرحلة التالية');
  refreshDecision();
  $('step-counter').textContent = L(
    `שלב ${index + 1} מתוך ${stageIds.length}`,
    `المرحلة ${index + 1} من ${stageIds.length}`,
  );
  if (scroll) $('card-editor').scrollIntoView({ block: 'start', behavior: 'instant' });
  updateSuggestion();
  if(journey && ['review','decision'].includes(stageId)) {
    const page=pages()[index], card=collect();
    page.querySelector('.journey-summary')?.remove();
    const brief=document.createElement('div');
    brief.className='journey-summary';
    if(stageId==='decision') {
      const prompt=document.createElement('strong');
      prompt.textContent=L('צורך אמיתי · יכולות חיוניות · ייחודיות · בהירות','حاجة حقيقية · قدرات أساسية · تميّز · وضوح');
      brief.append(prompt);
    }
    for(const stage of RESEARCH_SPACE.stages.slice(0,5)){
      const row=document.createElement('p');
      row.textContent=stage.title[languageOf()]+' · '+stage.required.map(k=>card[k]||L('חסר','ناقص')).join(' · ');
      const edit=document.createElement('button');
      edit.type='button';edit.className='btn';edit.textContent=L('דיוק','تعديل');
      edit.onclick=()=>navigate(stage.id);row.append(' ',edit);brief.append(row);
    }
    if(card.unique_value)brief.append(document.createTextNode(card.unique_value));
    page.querySelector('.step-head').after(brief);
    if(stageId==='review' && !journey.available(7))$('next').textContent=L('חזרה למרחב החקר','العودة إلى مساحة البحث');
  }
}

const resumeField = document.createElement('button');
resumeField.type = 'button';
resumeField.className = 'btn';
resumeField.id = 'resume-field';
$('card-overview-back').after(resumeField);
resumeField.addEventListener('click', () => {
  const key = resumeField.dataset.field;
  const target = key.startsWith('essential_') ? $(key)
    : form.querySelector('[data-choice-for="' + key + '"], [name="' + key + '"]') || $(key);
  if (!target) return;
  (target.closest('.field') || target).scrollIntoView({ block: 'center' });
  target.focus({ preventScroll: true });
});

function updateSuggestion() {
  const card = collect();
  const progress = researchProgress(card);
  const pending = pendingFields(card, RESEARCH_SPACE.stages[currentIndex()]);
  resumeField.hidden = !pending.length;
  resumeField.dataset.field = pending[0] || '';
  resumeField.textContent = L('לשדה החסר הבא · נותרו ', 'إلى الحقل الناقص التالي · المتبقي ') + pending.length;
  const suggested = progress.suggested;
  const allEditableComplete = progress.stages.filter(stage => editableStages.includes(stage.id)).every(stage => stage.status === 'completed');
  tabs().forEach(tab => {
    const status = progress.stages.find(stage => stage.id === tab.dataset.stageId)?.status || 'not_started';
    tab.dataset.status = status;
    tab.dataset.complete = String(status === 'completed');
    tab.dataset.started = String(status !== 'not_started');
    tab.dataset.suggested = String(tab.dataset.stageId === suggested && !allEditableComplete);
  });
  const started = progress.counts.completed + progress.counts.in_progress > 0;
  const suggestedIndex = stageIndex(suggested);
  $('continue-card').textContent = allEditableComplete
    ? L('חזרה לתשובות', 'العودة إلى الإجابات')
    : started ? L('ממשיכות לשלב ' + (suggestedIndex + 1), 'نتابع المرحلة ' + (suggestedIndex + 1))
      : L('מתחילות לחקור', 'نبدأ البحث');
  $('continue-card').dataset.target = allEditableComplete ? 'decision' : suggested;
  journey?.paint(progress);
  if(journey?.active) resumeField.hidden=true;
}

function setView(next, scroll = false) {
  journey?.close();
  view = next;
  workspace.dataset.view = next;
  $('card-editor').hidden = next !== 'editor';
  $('card-overview-heading').hidden = next !== 'overview';
  $('card-continue-row').hidden = next !== 'overview';
  show(stageId, scroll && next === 'editor');
  if (scroll && next === 'overview') workspace.scrollIntoView({ block: 'start', behavior: 'instant' });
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
  if (journey?.busy) return false;
  if (saving) return (await saving) ? flush() : false;
  if (!dirty && !rosterDirty) return true;
  saving = (async () => {
    await Promise.resolve();
    try {
      if (dirty) {
        dirty = false;
        try {
          if(journey?.active) await journey.persist();
          else {
          const card = collect();
          const result = await workspaceRequest('portzot_card_save', {
            version, step: currentIndex(), stage: stageId, card,
          });
          version = result.version;
          proposal = result.proposal || proposal;
          retained = mergeAnswers(retained, card);
          journey?.update(result.journey);
          if(journey)updateSuggestion();
          }
        } catch (error) { dirty = true; throw error; }
      }
      if (rosterDirty) {
        const value = rosterValues();
        const members = value.map(name => name.trim());
        if (members.length < 1 || members.length > ROSTER_MAX || members.some(name => !name || name.length > 80)) {
          throw Error('members');
        }
        const result = await workspaceRequest('save', { version, name: groupName, members, proposal });
        version = result.version;
        proposal = result.proposal || proposal;
        if (rosterValues().join('\n') === value.join('\n')) {
          rosterDirty = false;
          renderRoster(result.members || members);
        }
      }
      if (!dirty && !rosterDirty) setStatus('saved', L('נשמר במרחב החקר של הקבוצה', 'تم الحفظ في مساحة بحث المجموعة'));
      return true;
    } catch (error) {
      if (error.message === 'members') {
        setStatus('error', L('יש למלא שם בכל תיבה.', 'املأن الاسم في كل خانة.'));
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
  if(journey?.jump(nextId))return;
  if (!editableStages.includes(nextId) || (journey && !journey.available(stageIndex(nextId)+1))) return;
  if (journey && !await flush())return;
  if (rosterDirty && !(await flush())) return;
  const previous = stageId;
  setView('editor');
  show(nextId, true);
  if (!journey && stageId !== previous) schedule();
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
    renderRoster(state.members || []);
    $('card-feedback').textContent = state.feedback || '';
    $('card-feedback').hidden = !state.feedback;
    $('card-topic').hidden = !state.topics?.length;
    $('card-topic-label').textContent = L('הקשר לנושא הפעילות', 'صلة الحل بموضوع النشاط') + ' · ' + (state.topics || []).join(', ');
    const previous = Object.fromEntries(Object.entries(savedFields).map(([key, field]) => [field, state.proposal?.[key] || '']));
    const product = { 'מוצר פיזי חכם': 'physical', 'מוצר דיגיטלי': 'digital', 'מוצר משולב': 'hybrid' }[state.proposal?.product_type];
    if (product) previous.product_type = product;
    if (state.proposal?.technology) previous.tech_other = state.proposal.technology;
    if(state.journey) {
      journey=installJourney(state,{collect,schedule,flush,navigate,refresh:updateSuggestion,overview:()=>setView('overview',true),save:saveStage});
      restore(unresolved(state.card||{},previous));
    } else restore(state.card || previous);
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

async function saveStage(step,data,send=false) {
  const result=await workspaceRequest('portzot_stage_save',{step,data,version,send:send?'yes':'no'});
  version=result.version;
  journey.update(result.journey);
  return result;
}
document.addEventListener('visibilitychange', async()=>{
  if(!journey || !groupId || document.hidden || dirty || saving || rosterDirty)return;
  try{
    const result=await workspaceRequest('portzot_card_load');
    if(result.version===version){journey.update(result.journey);updateSuggestion();}
    else setStatus('error',L('קיימת גרסה חדשה. יש לרענן לפני העריכה.','توجد نسخة أحدث. حدّثن الصفحة قبل التعديل.'));
  }catch{setStatus('error',L('לא ניתן לרענן את הזמינות','تعذّر تحديث الإتاحة'));}
});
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
  if (journey && stageId==='review' && !journey.available(7)) {
    void flush().then(ok=>{if(ok)setView('overview',true);});return;
  }
  if (stageId !== 'decision') navigate(editableStages[currentIndex() + 1]);
  else {
    if (!decisionReady(collect())) return;
    if(journey){
      void (async()=>{
        if(!await flush())return;
        $('next').disabled=true;
        try {
          await saveStage(7,{});
          setView('overview',true);
        }catch(error){
          setStatus('error',error.message==='incomplete'?L('לפני GO השלימו את שלבים 1–6','أكملن المراحل 1–6 قبل GO'):L('ההחלטה לא אושרה. בדקו את הגרסה והחיבור.','لم يتم تأكيد القرار. تحقّقن من النسخة والاتصال.'));
        }finally{refreshDecision();}
      })();return;
    }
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
$('add-flow-step').addEventListener('click', () => {
  if (flowVisible >= 6) return;
  flowVisible++;
  refreshFlow();
  $('flow_' + flowVisible).focus();
});
function onQuestionEdit(event) {
  const match = /^flow_([1-6])$/.exec(event.target.id || '');
  if (match && !event.target.value.trim()) {
    // A deliberately erased flow step is no longer a friction location.
    const checkbox = form.querySelector('[data-choice-for="friction_detail"][value="' + match[1] + '"]');
    if (checkbox?.checked && journey) {
      setStatus('error',L('שלב שנבחר כנקודת קושי נמחק. בדקו את הבחירה.','حُذفت خطوة مرتبطة بصعوبة. راجعن الاختيار.'));
    } else if (checkbox) checkbox.checked = false;
  }
  refreshFlow();
  refreshOtherDetails();
  refreshDecision();
  window.updateProductJourney?.();
  schedule();
}
form.addEventListener('input', onQuestionEdit);
form.addEventListener('change', onQuestionEdit);
$('card-members').addEventListener('input', () => {
  rosterDirty = true;
  setStatus('idle', L('שמות המשתתפות טרם נשמרו', 'لم تُحفظ أسماء المشاركات بعد'));
});
$('card-members').addEventListener('click', event => {
  const button = event.target.closest('[data-remove]');
  if (!button) return;
  const names = rosterValues();
  if (names.length < 2) return;
  names.splice(Number(button.dataset.remove), 1);
  renderRoster(names);
  rosterDirty = true;
  setStatus('idle', L('שמות המשתתפות טרם נשמרו', 'لم تُحفظ أسماء المشاركات بعد'));
});
$('add-member').addEventListener('click', () => {
  const names = rosterValues();
  if (names.length >= ROSTER_MAX) return;
  names.push('');
  renderRoster(names);
  rosterDirty = true;
  rosterInputs().at(-1)?.focus();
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
