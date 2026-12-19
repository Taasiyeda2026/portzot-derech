import { mountPosterNavigation, hideOnRestore, requireWorkspace, trWorkspace as L, workspaceRequest } from '../../../js/research-workspace.js';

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
  const mapped = {
    projectName: state.proposal?.name,
    audience: state.proposal?.audience,
    solution: state.proposal?.solution,
    problem: state.problem,
    studentNames: state.members?.join(', '),
    schoolName: state.school,
    className: state.className,
  };
  for (const [key, value] of Object.entries(mapped)) {
    if (key in answers && !answers[key]?.trim() && value) answers[key] = value;
  }
}
