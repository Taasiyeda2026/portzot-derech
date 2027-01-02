import { mappedPoster } from '../../../js/journey-model.js';
import { mountPosterNavigation, hideOnRestore, requireWorkspace, trWorkspace as L, workspaceRequest } from '../../../js/research-workspace.js';
import { posterPrefill } from '../../../js/research-space-config.js';

export async function openResearchPoster(root) {
  hideOnRestore(root);
  const { state } = await requireWorkspace('portzot_poster_load');
  let project = state.project || null;
  let version = state.version;
  let dirty = false;
  let saving;
  let timer;
  const status = document.createElement('p');
  status.setAttribute('role','status');
  root.before(status);
  async function flush() {
    if (saving) return (await saving) ? flush() : false;
    if (!dirty) return true;
    dirty = false;
    const snapshot = project;
    saving = (async () => {
      try {
        const result = await workspaceRequest('portzot_poster_save', { version, project: snapshot });
        version = result.version;
        if (!dirty) status.textContent = L('הפוסטר נשמר בקבוצה', 'تم حفظ الملصق للمجموعة');
        return true;
      } catch (error) {
        dirty = true;
        status.textContent = error.message === 'conflict'
          ? L('הפוסטר עודכן בחלון אחר. יש לטעון מחדש לפני השמירה.', 'حُدّث الملصق في نافذة أخرى. أعدن التحميل قبل الحفظ.')
          : L('השמירה נכשלה. נסו שוב ובדקו את גודל התמונות.', 'تعذّر الحفظ. حاولن مجددًا وتحقّقن من حجم الصور.');
        return false;
      } finally { saving = null; }
    })();
    return saving;
  }
  const showStage = mountPosterNavigation(flush);
  window.addEventListener('beforeunload', event => {
    if (dirty || saving) {
      event.preventDefault();
      event.returnValue = '';
    }
  });
  return {
    state, showStage,
    load: () => project,
    save(next) {
      project = next;
      dirty = true;
      status.textContent = L('שומרות פוסטר…', 'جارٍ حفظ الملصق…');
      clearTimeout(timer);
      timer = setTimeout(() => void flush(), 650);
    },
    flush,
  };
}

export function prefillResearchAnswers(answers, state) {
  if(state.journey?.available?.[5] && state.journey.drafts[9]?.data.route !== "hybrid") {
    const mapped=mappedPoster(state);
    for(const id of Object.keys(answers)) if (!answers[id] && mapped[id]) answers[id]=mapped[id];
    return;
  }
  const filled = posterPrefill(answers, state);
  for (const key of Object.keys(answers)) answers[key] = filled[key];
}
