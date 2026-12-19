import { getVisualSlots, getPosterFields, FIELD_DEFINITIONS, BACKGROUNDS, AVAILABLE_FONTS } from '../physical/config.js';
import { saveProject as saveLegacyProject, loadProject as loadLegacyProject, clearProject } from '../../shared/storage.js';
import { openResearchPoster, prefillResearchAnswers } from '../../shared/research-poster.js';
import { createPosterSubmission, updatePosterSubmission, fetchPosterSubmission, listPosterSubmissionsByGroupCode } from '../../shared/poster-submissions.js';
import { resolveSchoolConfig } from '../../shared/poster-schools.js';
import { normalizeImagePrompts } from '../../shared/poster-submissions.js';

const root = document.getElementById('root');
const pageParams = new URLSearchParams(window.location.search);
const inResearch = pageParams.get('workspace') === '1';

function researchRetry() {
  const link = document.createElement('a');
  link.href = new URL('../../../../steps/prd-card.html', import.meta.url);
  link.textContent = document.documentElement.lang === 'ar' ? 'العودة إلى بطاقة التوصيف' : 'חזרה לכרטיס האפיון';
  root.dataset.researchBlocked = 'true';
  root.replaceChildren(link);
}

let research;
if (inResearch) {
  root.replaceChildren();
  if (pageParams.get('lang') === 'ar') document.documentElement.lang = 'ar';
  try { research = await openResearchPoster(root); }
  catch {
    researchRetry();
    // Stop before any legacy draft or submission can be loaded.
    throw Error('research_workspace_unavailable');
  }
}
const loadProject = inResearch ? research.load : loadLegacyProject;
const saveProject = inResearch ? project => {
  const previous = research.load()?.splitFlowState?.workspaceStages;
  const split = project.splitFlowState;
  research.save({ ...project, splitFlowState: {
    ...split, workspaceStages: { ...previous, [workspaceStage()]: true },
  } });
} : saveLegacyProject;

const PRODUCT_TYPES = ['app', 'physical', 'website', 'digital'];

function resolveRequestedProductType() {
  const params = new URLSearchParams(window.location.search);
  const typeFromUrl = params.get('type');
  const requested = typeof typeFromUrl === 'string' && typeFromUrl.trim()
    ? typeFromUrl.trim().toLowerCase()
    : (window.__POSTER_SPLIT_PRODUCT__ || '').toString().trim().toLowerCase();

  return PRODUCT_TYPES.includes(requested) ? requested : 'website';
}

// Source of truth: all entry points use exactly the same research-poster flow and structure.
// productType is auxiliary metadata only.
const storedProductType = research?.load()?.productType;
const requestedProductType = PRODUCT_TYPES.includes(storedProductType) ? storedProductType : resolveRequestedProductType();
const productType = requestedProductType;
// ── School configuration ──────────────────────────────────────────────────────
const requestedSchoolSlug = (inResearch ? research.load()?.school_slug : pageParams.get('school')) || 'default';
const freshStartRequested = !inResearch && (pageParams.get('fresh') === '1' || pageParams.get('start') === '1');
const requestedPosterId = (inResearch ? '' : pageParams.get('poster_id') || '').trim();
const requestedGroupCode = (inResearch ? '' : pageParams.get('group') || '').trim();
const hasScopedPosterContext = Boolean(requestedPosterId || requestedGroupCode);
const schoolConfig = await resolveSchoolConfig(requestedSchoolSlug);
const schoolSlug = schoolConfig.slug || 'default';
const schoolKnown = schoolConfig.known !== false;
const SUBMISSION_ID_KEY = `poster_submission_id:${schoolSlug}:${productType}`;
const SCOPED_SUBMISSION_ID_KEY = requestedPosterId
  ? `poster_submission_id:${schoolSlug}:poster:${requestedPosterId}`
  : requestedGroupCode
    ? `poster_submission_id:${schoolSlug}:group:${requestedGroupCode}`
    : SUBMISSION_ID_KEY;
const CONTEXT_STORAGE_PREFIX = `poster_submission_id:${schoolSlug}:`;
const STEP_LABELS = productType === 'physical'
  ? ['שאלות חקר', 'פרומפט ותמונות', 'פוסטר']
  : ['שאלות חקר', 'פרומפט', 'תמונות', 'פוסטר'];
const MAX_STEP = STEP_LABELS.length;

const PRODUCT_TITLE = {
  physical: 'מוצר פיזי',
  website: 'אתר',
  app: 'אפליקציה',
  digital: 'מוצר דיגיטלי'
};

const QUALITY_REQUIREMENTS = 'poster-friendly composition, correct image ratio according to the poster visual slot, precise framing, important details inside the safe center area, high quality, clean composition, no watermark, no text overlay, no logo';
const DESIGN_COLORS = ['#5E2750', '#1a3a6b', '#1a5c3a', '#7a1a1a', '#b5520a', '#1a4a5c', '#2d2d2d', '#1f2937'];
const SHAPE_OPTIONS = [
  { value: 0, label: 'חד' },
  { value: 10, label: 'מעוגל' },
  { value: 20, label: 'עגול' }
];
const TITLE_READABILITY_EFFECT_OPTIONS = [
  { value: 'none', label: 'ללא אפקט' },
  { value: 'halo', label: 'הילה' },
  { value: 'outline', label: 'מתאר' },
  { value: 'halo-outline', label: 'הילה + מתאר' }
];

const posterSize = loadProject(schoolSlug)?.posterSize || 'A4';
const valueFieldDef = FIELD_DEFINITIONS.find((field) => field.id === 'value');
const valueRect = getPosterFields(posterSize, productType).find((field) => field.id === 'value');

function deriveCharsByFieldPortion(portion) {
  const charsPerLine = Math.floor(valueRect.width / (valueFieldDef.fontSize * 0.55));
  const lines = Math.floor(valueRect.height / (valueFieldDef.fontSize * valueFieldDef.lineHeight));
  return Math.max(42, Math.floor(charsPerLine * lines * portion));
}

const FEEDBACK_MAX = deriveCharsByFieldPortion(0.45);
const IMPROVEMENT_MAX = deriveCharsByFieldPortion(0.4);

const RESEARCH_FIELDS = [
  ['projectName', 'שם המיזם', requestedProductType === 'app' ? 25 : 20],
  ['studentNames', 'שמות התלמידות', 80],
  ['className', 'כיתה', 30],
  ['schoolName', 'בית הספר', 50],
  ['description', 'תיאור קצר של המיזם', requestedProductType === 'app' ? 70 : 75],
  ['problem', 'מה הבעיה שזיהיתן?', requestedProductType === 'app' ? 120 : 130],
  ['audience', 'על מי הבעיה משפיעה?', 75],
  ['researchQuestion', 'מה הייתה שאלת החקר הטכנולוגית?', 90],
  ['research_1', 'איזה חקר ביצעתן? 1', requestedProductType === 'app' ? 45 : 42],
  ['research_2', 'איזה חקר ביצעתן? 2', requestedProductType === 'app' ? 45 : 42],
  ['research_3', 'איזה חקר ביצעתן? 3', requestedProductType === 'app' ? 45 : 42],
  ['findings', 'מה גיליתן בעקבות החקר?', requestedProductType === 'app' ? 120 : 110],
  ['requirements_1', 'מה היה חשוב שהפתרון יכלול? 1', requestedProductType === 'app' ? 45 : 42],
  ['requirements_2', 'מה היה חשוב שהפתרון יכלול? 2', requestedProductType === 'app' ? 45 : 42],
  ['requirements_3', 'מה היה חשוב שהפתרון יכלול? 3', requestedProductType === 'app' ? 45 : 42],
  [
    'solution',
    requestedProductType === 'physical' ? 'מהו המוצר הפיזי שפיתחתן?' : (requestedProductType === 'website' ? 'מהו האתר שפיתחתן?' : 'מהי האפליקציה שפיתחתן?'),
    requestedProductType === 'app' ? 120 : 130
  ],
  [
    'howItWorks_1',
    requestedProductType === 'physical' ? 'איך משתמשת במוצר? 1' : (requestedProductType === 'website' ? 'מה המשתמשת עושה באתר? 1' : 'איך המשתמשת משתמשת באפליקציה? 1'),
    requestedProductType === 'app' ? 45 : 42
  ],
  [
    'howItWorks_2',
    requestedProductType === 'physical' ? 'איך משתמשת במוצר? 2' : (requestedProductType === 'website' ? 'מה המשתמשת עושה באתר? 2' : 'איך המשתמשת משתמשת באפליקציה? 2'),
    requestedProductType === 'app' ? 45 : 42
  ],
  [
    'howItWorks_3',
    requestedProductType === 'physical' ? 'איך משתמשת במוצר? 3' : (requestedProductType === 'website' ? 'מה המשתמשת עושה באתר? 3' : 'איך המשתמשת משתמשת באפליקציה? 3'),
    requestedProductType === 'app' ? 45 : 42
  ],
  ['value', 'מה הערך המרכזי של הפתרון?', requestedProductType === 'app' ? 90 : 110],
  ['feedbackReceived', 'מה המשוב שקיבלנו?', requestedProductType === 'app' ? 90 : Math.max(FEEDBACK_MAX, 110)],
  ['improvementsAfterFeedback', 'מה שיפרנו בעקבות המשוב?', requestedProductType === 'app' ? 90 : Math.max(IMPROVEMENT_MAX, 110)],
  ['slogan', 'סלוגן לתחתית הפוסטר', 60]
];

const activeQuestions = schoolConfig.questions || RESEARCH_FIELDS;
const activeBackgrounds = schoolConfig.backgrounds || BACKGROUNDS;

const SCREEN_TYPE_OPTIONS = ['מסך פתיחה', 'מסך בית', 'חיפוש', 'פעולה מרכזית', 'תוצאות', 'אזור אישי', 'פרופיל', 'הרשמה', 'התחברות', 'מעקב', 'אחר'];
const COMPONENT_OPTIONS = ['כותרת', 'תפריט', 'ניווט תחתון', 'כפתור פעולה ראשי', 'כרטיסיות', 'גרף', 'רשימה', 'טופס', 'פרופיל', 'מפה', 'התראות', 'אזור מידע', 'תמונת פתיחה', 'אחר'];
const EMPHASIS_OPTIONS = ['הפעולה המרכזית', 'הכפתור הראשי', 'הניווט', 'המידע המרכזי', 'התוצאה', 'הפשטות', 'העיצוב', 'אחר'];
const STYLE_OPTIONS = ['מודרני', 'נקי', 'טכנולוגי', 'ידידותי', 'צעיר', 'מקצועי', 'מינימליסטי', 'חם אנושי', 'אחר'];
const REALISM_OPTIONS = ['ריאליסטי', 'חצי ריאליסטי', 'אילוסטרטיבי', 'מוקאפ UI/UX', 'אחר'];
const AVOID_OPTIONS = ['עומס', 'טקסט ארוך מדי', 'אלמנטים לא קשורים', 'יותר מדי צבעים', 'לוגואים אמיתיים', 'עיצוב עמוס', 'אחר'];
const SHARED_VISUAL_DEFAULTS = {
  style: [],
  styleOther: '',
  realism: '',
  realismOther: '',
  colors: '',
  avoid: [],
  avoidOther: ''
};

const PHYSICAL_MAIN_OPTIONS = {
  appearance: ['מונח על משטח', 'מוחזק ביד', 'בתצוגה ישירה', 'בזווית דינמית', 'אחר'],
  highlight: ['המנגנון המרכזי', 'פשטות השימוש', 'החדשנות', 'החומריות', 'הגודל היחסי', 'אחר'],
  material: ['פלסטיק', 'מתכת', 'עץ', 'בד', 'שילוב חומרים', 'אחר'],
  background: ['רקע נקי ובהיר', 'רקע כיתה', 'רקע מעבדה', 'רקע ביתי', 'רקע טכנולוגי', 'אחר'],
  angle: ['חזית', 'זווית 3/4', 'מלמעלה', 'מקרוב', 'אחר']
};

const PHYSICAL_USAGE_OPTIONS = {
  user: ['ילדה', 'נערה', 'בוגרת', 'צוות תלמידות', 'אחר'],
  peopleCount: ['משתמשת אחת', 'שתיים', 'שלוש ומעלה', 'אחר'],
  location: ['כיתה', 'בית', 'מעבדה', 'חצר בית ספר', 'מרחב קהילתי', 'אחר'],
  props: ['שולחן עבודה', 'מחברת', 'טלפון', 'מחשב נייד', 'כלי כתיבה', 'אחר'],
  highlight: ['אופן השימוש', 'הפעולה המרכזית', 'קלות שימוש', 'הקשר לבעיה', 'האינטראקציה', 'אחר'],
  feeling: ['בטוח', 'רגוע', 'יעיל', 'נוח', 'חכם', 'אחר']
};

const state = {
  step: 1,
  research: Object.fromEntries(activeQuestions.map(([key]) => [key, ''])),
  errors: {},
  visibleErrors: [],
  navErrorMessage: '',
  sharedVisualPrompt: { ...SHARED_VISUAL_DEFAULTS },
  physicalPrompt: {
    main: {
      appearance: '', appearanceOther: '', highlight: [], highlightOther: '', material: '', materialOther: '',
      background: '', backgroundOther: '', description: '', mainMessage: '', angle: '', angleOther: ''
    },
    usage: {
      user: '', userOther: '', peopleCount: '', peopleCountOther: '', location: '', locationOther: '', action: '',
      props: [], propsOther: '', highlight: [], highlightOther: '', takeaway: '', feeling: '', feelingOther: ''
    }
  },
  prototypeScreens: Array.from({ length: 3 }, (_, index) => ({
    number: index + 1,
    type: '',
    shortName: '',
    view: '',
    action: '',
    components: [],
    componentsOther: '',
    emphasis: [],
    emphasisOther: '',
    viewerUnderstand: '',
    primaryFocus: '',
    secondaryElements: ''
  })),
  prototypeFlow: { start: '', end: '', summary: '', hasBranch: '', branch: '' },
  images: Array.from({ length: 3 }, (_, index) => ({
    id: index + 1,
    screenRef: `${index + 1}`,
    emphasis: [],
    emphasisOther: '',
    takeaway: ''
  })),
  design: {
    background: loadProject(schoolSlug)?.background || null,
    titleFont: AVAILABLE_FONTS[0]?.value || 'IBM Plex Sans Hebrew',
    titleColor: '#5E2750',
    textColor: '#1f2937',
    titleReadabilityEffect: 'none',
    shape: 20
  },
  slotImages: { visual_1: null, visual_2: null, visual_3: null },
  slotUploadStatus: { visual_1: 'empty', visual_2: 'empty', visual_3: 'empty' },
  pendingWarningStep: null,
  submitStatus: 'idle',
  submitMessage: ''
};

function migrateSharedVisualPrompt(splitFlowState = {}) {
  const nextShared = {
    ...SHARED_VISUAL_DEFAULTS,
    ...(splitFlowState.sharedVisualPrompt || {})
  };
  if (nextShared.style.length && nextShared.realism) return nextShared;

  const oldPhysicalMain = splitFlowState.physicalPrompt?.main || {};
  const oldPhysicalUsage = splitFlowState.physicalPrompt?.usage || {};
  const oldFirstImage = splitFlowState.images?.[0] || {};
  const fallback = oldPhysicalMain.style?.length
    ? oldPhysicalMain
    : (oldPhysicalUsage.style?.length ? oldPhysicalUsage : oldFirstImage);

  return {
    ...nextShared,
    style: nextShared.style.length ? nextShared.style : (fallback.style || []),
    styleOther: nextShared.styleOther || fallback.styleOther || '',
    realism: nextShared.realism || fallback.realism || '',
    realismOther: nextShared.realismOther || fallback.realismOther || '',
    colors: nextShared.colors || fallback.colors || '',
    avoid: nextShared.avoid.length ? nextShared.avoid : (fallback.avoid || []),
    avoidOther: nextShared.avoidOther || fallback.avoidOther || ''
  };
}

function mapImagePromptsToSplitFlow(imagePrompts = {}) {
  const prompts = normalizeImagePrompts(imagePrompts);
  const screens = Array.isArray(prompts.screens) ? prompts.screens : [];
  const styleList = (prompts.visual_style || '')
    .split(/[,\n;|]+/)
    .map((value) => value.trim())
    .filter(Boolean);
  const avoidList = (prompts.avoid_showing || '')
    .split(/[,\n;|]+/)
    .map((value) => value.trim())
    .filter(Boolean);

  const sharedVisualPrompt = {
    ...SHARED_VISUAL_DEFAULTS,
    style: styleList,
    realism: prompts.realism_level || '',
    colors: prompts.important_colors || '',
    avoid: avoidList
  };

  const prototypeScreens = Array.from({ length: 3 }, (_, index) => {
    const source = screens[index] || {};
    return {
      number: index + 1,
      type: source.screen_type || '',
      shortName: source.screen_title || '',
      view: source.what_we_see || '',
      action: source.what_user_does || '',
      components: (source.components || '')
        .split(/[,\n;|]+/)
        .map((value) => value.trim())
        .filter(Boolean),
      componentsOther: '',
      emphasis: (source.main_focus || source.what_stands_out || '')
        .split(/[,\n;|]+/)
        .map((value) => value.trim())
        .filter(Boolean),
      emphasisOther: '',
      viewerUnderstand: source.what_to_understand || '',
      primaryFocus: source.main_focus || source.what_stands_out || '',
      secondaryElements: ''
    };
  });

  const images = Array.from({ length: 3 }, (_, index) => {
    const source = screens[index] || {};
    return {
      id: index + 1,
      screenRef: `${index + 1}`,
      emphasis: (source.main_focus || source.what_stands_out || '')
        .split(/[,\n;|]+/)
        .map((value) => value.trim())
        .filter(Boolean),
      emphasisOther: '',
      takeaway: source.what_to_understand || ''
    };
  });

  return { sharedVisualPrompt, prototypeScreens, images };
}

async function resolveExistingSubmission() {
  if (requestedPosterId) {
    console.info('[split-flow] poster_id requested:', requestedPosterId);
    try {
      const submission = await fetchPosterSubmission(requestedPosterId);
      if (!submission) {
        console.warn('[split-flow] submission not found for poster_id:', requestedPosterId);
        return { mode: 'not_found', message: `לא נמצא פוסטר עבור poster_id=${requestedPosterId}.` };
      }
      if (!submission?.poster_data) {
        console.warn('[split-flow] submission found without poster_data for poster_id:', requestedPosterId);
        return { mode: 'invalid', message: `הפוסטר poster_id=${requestedPosterId} לא מכיל נתונים תקינים.` };
      }
      const submissionGroupCode = (submission?.poster_data?.pitch_group_code || '').toString().trim();
      if (requestedGroupCode && submissionGroupCode && submissionGroupCode !== requestedGroupCode) {
        return { mode: 'conflict', message: 'poster_id לא שייך לקבוצה המבוקשת.' };
      }
      console.info('[split-flow] submission found for poster_id:', requestedPosterId, submission.id);
      return { mode: 'single', submission };
    } catch (error) {
      console.error('[split-flow] failed to fetch poster by poster_id:', requestedPosterId, error);
      return { mode: 'error', message: `טעינת הפוסטר poster_id=${requestedPosterId} נכשלה.` };
    }
  }

  try {
    if (!requestedGroupCode) return { mode: 'none' };
    console.info('[split-flow] group requested without poster_id:', requestedGroupCode);
    const matches = await listPosterSubmissionsByGroupCode(requestedGroupCode);
    console.info('[split-flow] group submissions found:', matches.length);
    if (matches.length === 1) return { mode: 'single', submission: matches[0] };
    if (matches.length > 1) return { mode: 'multi', message: `נמצאו כמה פוסטרים לקבוצה ${requestedGroupCode}. בחרי poster_id מדויק מהאדמין.` };
    return { mode: 'new_group' };
  } catch (error) {
    return { mode: 'error', message: 'טעינת הפוסטר מהשרת נכשלה.' };
  }
}

function resetActivePosterState() {
  state.step = 1;
  state.research = Object.fromEntries(activeQuestions.map(([key]) => [key, '']));
  state.errors = {};
  state.visibleErrors = [];
  state.navErrorMessage = '';
  state.sharedVisualPrompt = { ...SHARED_VISUAL_DEFAULTS };
  state.physicalPrompt = {
    main: { appearance: '', appearanceOther: '', highlight: [], highlightOther: '', material: '', materialOther: '', background: '', backgroundOther: '', description: '', mainMessage: '', angle: '', angleOther: '' },
    usage: { user: '', userOther: '', peopleCount: '', peopleCountOther: '', location: '', locationOther: '', action: '', props: [], propsOther: '', highlight: [], highlightOther: '', takeaway: '', feeling: '', feelingOther: '' }
  };
  state.prototypeScreens = Array.from({ length: 3 }, (_, index) => ({ number: index + 1, type: '', shortName: '', view: '', action: '', components: [], componentsOther: '', emphasis: [], emphasisOther: '', viewerUnderstand: '', primaryFocus: '', secondaryElements: '' }));
  state.prototypeFlow = { start: '', end: '', summary: '', hasBranch: '', branch: '' };
  state.images = Array.from({ length: 3 }, (_, index) => ({ id: index + 1, screenRef: `${index + 1}`, emphasis: [], emphasisOther: '', takeaway: '' }));
  state.design = { background: null, titleFont: AVAILABLE_FONTS[0]?.value || 'IBM Plex Sans Hebrew', titleColor: '#5E2750', textColor: '#1f2937', titleReadabilityEffect: 'none', shape: 20 };
  state.slotImages = { visual_1: null, visual_2: null, visual_3: null };
  state.slotUploadStatus = { visual_1: 'empty', visual_2: 'empty', visual_3: 'empty' };
  state.pendingWarningStep = null;
  state.submitStatus = 'idle';
  state.submitMessage = '';
}

function hydrateStateFromSubmission(submission) {
  const posterData = submission?.poster_data || {};
  const split = posterData.splitFlowState || {};
  const recoveredContentValues = (!posterData.contentValues || !Object.keys(posterData.contentValues).length) && hasRenderableResearch(split.research)
    ? buildPosterContentValuesFromResearch(split.research)
    : null;
  Object.assign(state.research, split.research || {});
  Object.assign(state.design, split.design || {});
  if (split.physicalPrompt?.main) Object.assign(state.physicalPrompt.main, split.physicalPrompt.main);
  if (split.physicalPrompt?.usage) Object.assign(state.physicalPrompt.usage, split.physicalPrompt.usage);
  if (Array.isArray(split.prototypeScreens)) state.prototypeScreens = state.prototypeScreens.map((screen, idx) => ({ ...screen, ...(split.prototypeScreens[idx] || {}) }));
  Object.assign(state.prototypeFlow, split.prototypeFlow || {});
  if (Array.isArray(split.images)) state.images = state.images.map((image, idx) => ({ ...image, ...(split.images[idx] || {}) }));
  state.sharedVisualPrompt = migrateSharedVisualPrompt(split);
  state.slotImages = { ...(posterData.slotImages || {}) };
  if (submission?.id) localStorage.setItem(SCOPED_SUBMISSION_ID_KEY, submission.id);
  console.info('[split-flow] hydrated from Supabase', submission?.id || null);
  saveProject({
    ...(loadProject(schoolSlug) || {}),
    ...posterData,
    contentValues: recoveredContentValues
      ? { ...(posterData.contentValues || {}), ...recoveredContentValues }
      : posterData.contentValues,
    submissionId: submission?.id || null,
    pitch_group_code: requestedGroupCode || posterData.pitch_group_code || null
  });
}

function hydrateStateFromStorage() {
  if (freshStartRequested) return;
  const project = loadProject(schoolSlug);
  const stored = project?.splitFlowState;
  if (!stored || stored.productType !== productType) return;

  Object.assign(state.research, stored.research || {});
  if (!state.research.feedbackReceived && !state.research.improvementsAfterFeedback) {
    const legacy = state.research.feedbackAndImprovements
      || [state.research.feedback || '', state.research.improvement || ''].filter(Boolean).join('\n');
    if (legacy) state.research.feedbackReceived = legacy;
  }
  if (!state.research.studentNames) {
    const names = [project?.contentValues?.student1, project?.contentValues?.student2, project?.contentValues?.student3]
      .filter((value) => typeof value === 'string' && value.trim())
      .join(', ');
    state.research.studentNames = names;
  }
  if (!state.research.className && typeof project?.contentValues?.className === 'string') state.research.className = project.contentValues.className;
  if (!state.research.schoolName && typeof project?.contentValues?.schoolName === 'string') state.research.schoolName = project.contentValues.schoolName;
  Object.assign(state.design, stored.design || {});
  if (stored.physicalPrompt?.main) Object.assign(state.physicalPrompt.main, stored.physicalPrompt.main);
  if (stored.physicalPrompt?.usage) Object.assign(state.physicalPrompt.usage, stored.physicalPrompt.usage);
  if (Array.isArray(stored.prototypeScreens)) {
    state.prototypeScreens = state.prototypeScreens.map((screen, idx) => ({ ...screen, ...(stored.prototypeScreens[idx] || {}) }));
  }
  Object.assign(state.prototypeFlow, stored.prototypeFlow || {});
  if (Array.isArray(stored.images)) {
    state.images = state.images.map((image, idx) => ({ ...image, ...(stored.images[idx] || {}) }));
  }
  state.sharedVisualPrompt = migrateSharedVisualPrompt(stored);

  const imagePrompts = project?.image_prompts;
  if (imagePrompts && typeof imagePrompts === 'object') {
    const mapped = mapImagePromptsToSplitFlow(imagePrompts);
    state.sharedVisualPrompt = migrateSharedVisualPrompt({ ...stored, sharedVisualPrompt: mapped.sharedVisualPrompt });
    state.prototypeScreens = state.prototypeScreens.map((screen, idx) => ({
      ...screen,
      ...(mapped.prototypeScreens[idx] || {})
    }));
    state.images = state.images.map((image, idx) => ({
      ...image,
      ...(mapped.images[idx] || {})
    }));
  }
  state.slotImages = { visual_1: null, visual_2: null, visual_3: null, ...(project?.slotImages || {}) };
  Object.keys(state.slotUploadStatus).forEach((slotKey) => {
    state.slotUploadStatus[slotKey] = state.slotImages[slotKey] ? 'done' : 'empty';
  });
  if (stored.step) state.step = stored.step;
  console.info('[split-flow] hydrated from localStorage');
}

function splitStudentNames(rawNames) {
  const names = (rawNames || '')
    .split(/[\n,;|]+/)
    .map((item) => item.trim())
    .filter(Boolean);
  return [names[0] || '', names[1] || '', names[2] || ''];
}

function buildPosterContentValuesFromResearch(research = {}) {
  const [student1, student2, student3] = splitStudentNames(research.studentNames);
  return {
    projectName: research.projectName,
    description: research.description,
    problem: research.problem,
    audience: research.audience,
    researchQuestion: research.researchQuestion,
    research_1: research.research_1,
    research_2: research.research_2,
    research_3: research.research_3,
    findings: research.findings,
    requirements_1: research.requirements_1,
    requirements_2: research.requirements_2,
    requirements_3: research.requirements_3,
    solution: research.solution,
    howItWorks_1: research.howItWorks_1,
    howItWorks_2: research.howItWorks_2,
    howItWorks_3: research.howItWorks_3,
    value: research.value,
    feedbackReceived: research.feedbackReceived || '',
    improvementsAfterFeedback: research.improvementsAfterFeedback || '',
    slogan: research.slogan || '',
    student1,
    student2,
    student3,
    className: research.className || '',
    schoolName: research.schoolName || ''
  };
}

function buildPosterContentValues() {
  return buildPosterContentValuesFromResearch(state.research);
}

function hasRenderableResearch(research = {}) {
  return Object.values(research || {}).some((value) => typeof value === 'string' && value.trim());
}

function workspaceStage() {
  return state.step === 1 ? 'research' : state.step === MAX_STEP ? 'poster' : 'prompt';
}

function persistSplitFlowState() {
  const stored = loadProject(schoolSlug) || {};
  saveProject({
    ...stored,
    productType,
    school_slug: schoolSlug,
    slotImages: { ...state.slotImages },
    contentValues: {
      ...(stored.contentValues || {}),
      ...buildPosterContentValues()
    },
    splitFlowState: {
      ...(stored.splitFlowState || {}),
      productType,
      step: state.step,
      research: { ...state.research },
      sharedVisualPrompt: JSON.parse(JSON.stringify(state.sharedVisualPrompt)),
      physicalPrompt: JSON.parse(JSON.stringify(state.physicalPrompt)),
      prototypeScreens: JSON.parse(JSON.stringify(state.prototypeScreens)),
      prototypeFlow: { ...state.prototypeFlow },
      images: JSON.parse(JSON.stringify(state.images)),
      design: { ...state.design }
    }
  });
}


async function compressImageFile(file, maxWidth = 2000, maxHeight = 2600, quality = 0.94) {
  const sourceDataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('קובץ התמונה לא נקרא בהצלחה.'));
    reader.readAsDataURL(file);
  });

  const image = await new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('התמונה לא נתמכת או פגומה.'));
    img.src = sourceDataUrl;
  });

  const fileSizeMb = file.size / (1024 * 1024);
  const shouldCompress = image.width > maxWidth || image.height > maxHeight || fileSizeMb > 8;
  if (!shouldCompress) return sourceDataUrl;

  const widthScale = maxWidth / image.width;
  const heightScale = maxHeight / image.height;
  const scale = Math.min(1, widthScale, heightScale);
  const targetWidth = Math.max(1, Math.round(image.width * scale));
  const targetHeight = Math.max(1, Math.round(image.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('לא ניתן לעבד את התמונה כרגע.');
  ctx.drawImage(image, 0, 0, targetWidth, targetHeight);

  const webp = await canvasToDataUrlViaBlob(canvas, 'image/webp', quality);
  if (webp && webp.startsWith('data:image/webp')) return webp;
  const jpeg = await canvasToDataUrlViaBlob(canvas, 'image/jpeg', quality);
  if (!jpeg) throw new Error('לא ניתן לדחוס את התמונה כרגע.');
  return jpeg;
}

function canvasToDataUrlViaBlob(canvas, type, quality) {
  return new Promise((resolve) => {
    if (typeof canvas.toBlob !== 'function') {
      resolve(null);
      return;
    }
    canvas.toBlob((blob) => {
      if (!blob) {
        resolve(null);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    }, type, quality);
  });
}

function getSlotUploadStatus(slotKey) {
  return state.slotUploadStatus[slotKey] || 'empty';
}

function escapeHtml(text) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

const COUNTER_NEAR_LIMIT_RATIO = 0.85;

function getCounterState(length, max) {
  if (!Number.isFinite(max) || max <= 0) return { key: 'ok', label: 'תקין' };
  if (length > max) return { key: 'overflow', label: 'חריגה מהמותר' };
  if (length === max) return { key: 'full', label: 'מלא' };
  if (length >= Math.ceil(max * COUNTER_NEAR_LIMIT_RATIO)) return { key: 'near-limit', label: 'קרוב למגבלה' };
  return { key: 'ok', label: 'תקין' };
}

function renderCounter(value, max) {
  const { key, label } = getCounterState(value.length, max);
  return `<small class="split-counter ${key}">${label} ${value.length}/${max}</small>`;
}

function updateCounterForInput(input) {
  if (!input || input.maxLength <= 0) return;
  const max = Number(input.maxLength);
  const length = input.value.length;
  const stateInfo = getCounterState(length, max);
  input.classList.remove('char-state-ok', 'char-state-near-limit', 'char-state-full', 'char-state-overflow');
  input.classList.add(`char-state-${stateInfo.key}`);

  const container = input.closest('.split-field');
  if (container) {
    container.classList.remove('counter-ok', 'counter-near-limit', 'counter-full', 'counter-overflow');
    container.classList.add(`counter-${stateInfo.key}`);
  }

  const parent = input.parentElement;
  if (!parent) return;

  const existingCounters = Array.from(parent.querySelectorAll('.split-counter'));
  let counter = existingCounters.find((node) => node.dataset.counterFor === input.dataset.counterId)
    || existingCounters[0];

  if (!counter) {
    counter = document.createElement('small');
    counter.className = 'split-counter';
    input.insertAdjacentElement('afterend', counter);
  }

  if (!input.dataset.counterId) {
    const counterId = `${input.dataset.research || ''}-${input.dataset.physical || ''}-${input.dataset.screen || ''}-${input.dataset.flow || ''}-${input.dataset.image || ''}-${input.dataset.key || ''}-${Math.random().toString(36).slice(2, 8)}`;
    input.dataset.counterId = counterId;
  }
  counter.dataset.counterFor = input.dataset.counterId;

  existingCounters.forEach((node) => {
    if (node !== counter) node.remove();
  });

  counter.className = `split-counter ${stateInfo.key}`;
  counter.textContent = `${stateInfo.label} ${length}/${max}`;
}

function initializeCounters() {
  root.querySelectorAll('input[maxlength], textarea[maxlength]').forEach((input) => updateCounterForInput(input));
}

function validateResearch() {
  const stepErrors = {};
  activeQuestions.forEach(([key, label, max]) => {
    const value = (state.research[key] || '').trim();
    if (!value) stepErrors[key] = `השדה "${label}" הוא שדה חובה.`;
    if ((state.research[key] || '').length > max) stepErrors[key] = `אפשר להזין עד ${max} תווים.`;
  });
  state.errors = stepErrors;
  return stepErrors;
}

function resolveOtherValue(value, otherValue) {
  return value === 'אחר' ? (otherValue || '').trim() : value;
}

function resolveOtherList(values, otherValue) {
  const filtered = (values || []).filter((item) => item && item !== 'אחר');
  if ((values || []).includes('אחר') && (otherValue || '').trim()) filtered.push(otherValue.trim());
  return filtered;
}

function clearWhenOtherNotSelected(container, listKey, otherKey) {
  const selected = container[listKey];
  const hasOther = Array.isArray(selected) ? selected.includes('אחר') : selected === 'אחר';
  if (!hasOther && container[otherKey]) container[otherKey] = '';
}

function sanitizeOtherFields() {
  const { main, usage } = state.physicalPrompt;
  const shared = state.sharedVisualPrompt;
  clearWhenOtherNotSelected(main, 'appearance', 'appearanceOther');
  clearWhenOtherNotSelected(main, 'highlight', 'highlightOther');
  clearWhenOtherNotSelected(main, 'material', 'materialOther');
  clearWhenOtherNotSelected(main, 'background', 'backgroundOther');

  clearWhenOtherNotSelected(usage, 'user', 'userOther');
  clearWhenOtherNotSelected(usage, 'peopleCount', 'peopleCountOther');
  clearWhenOtherNotSelected(usage, 'location', 'locationOther');
  clearWhenOtherNotSelected(usage, 'props', 'propsOther');
  clearWhenOtherNotSelected(usage, 'highlight', 'highlightOther');
  clearWhenOtherNotSelected(shared, 'style', 'styleOther');
  clearWhenOtherNotSelected(shared, 'realism', 'realismOther');
  clearWhenOtherNotSelected(shared, 'avoid', 'avoidOther');

  state.prototypeScreens.forEach((screen) => {
    clearWhenOtherNotSelected(screen, 'type', 'shortName');
    clearWhenOtherNotSelected(screen, 'components', 'componentsOther');
    clearWhenOtherNotSelected(screen, 'emphasis', 'emphasisOther');
  });

  state.images.forEach((image) => {
    clearWhenOtherNotSelected(image, 'emphasis', 'emphasisOther');
  });
}

function validatePhysicalPrompt() {
  const { main, usage } = state.physicalPrompt;
  const errors = {};

  if (!main.appearance) errors.mainAppearance = 'בחרי איך המוצר מופיע.';
  if (main.highlight.length < 1 || main.highlight.length > 3) errors.mainHighlight = 'בחרי בין פריט אחד לשלושה.';
  if (!main.material) errors.mainMaterial = 'בחרי חומר או מרקם.';
  if (!main.background) errors.mainBackground = 'בחרי רקע רצוי.';
  if (!main.mainMessage.trim()) errors.mainMessage = 'תארי את המסר המרכזי של המוצר.';
  if (!main.angle) errors.mainAngle = 'בחרי זווית צילום מועדפת.';
  if (!main.description.trim()) errors.mainDescription = 'תארי מה צריך לראות בתמונה.';

  if (!usage.user) errors.usageUser = 'בחרי מי משתמשת במוצר.';
  if (!usage.peopleCount) errors.usageCount = 'בחרי כמה אנשים בתמונה.';
  if (!usage.location) errors.usageLocation = 'בחרי איפה מתרחש השימוש.';
  if (!usage.action.trim()) errors.usageAction = 'תארי את הפעולה המוצגת.';
  if (usage.highlight.length < 1 || usage.highlight.length > 3) errors.usageHighlight = 'בחרי בין פריט אחד לשלושה.';
  if (!usage.takeaway.trim()) errors.usageTakeaway = 'תארי מה חשוב שהצופה תבין.';
  if (!usage.feeling) errors.usageFeeling = 'בחרי תחושה רצויה.';

  if (main.appearance === 'אחר' && !main.appearanceOther.trim()) errors.mainAppearanceOther = 'נבחר "אחר" – השלימי פירוט קצר.';
  if (main.highlight.includes('אחר') && !main.highlightOther.trim()) errors.mainHighlightOther = 'נבחר "אחר" – השלימי פירוט קצר.';
  if (main.material === 'אחר' && !main.materialOther.trim()) errors.mainMaterialOther = 'נבחר "אחר" – השלימי פירוט קצר.';
  if (main.background === 'אחר' && !main.backgroundOther.trim()) errors.mainBackgroundOther = 'נבחר "אחר" – השלימי פירוט קצר.';
  if (main.angle === 'אחר' && !main.angleOther.trim()) errors.mainAngleOther = 'נבחר "אחר" – השלימי פירוט קצר.';
  if (usage.user === 'אחר' && !usage.userOther.trim()) errors.usageUserOther = 'נבחר "אחר" – השלימי פירוט קצר.';
  if (usage.peopleCount === 'אחר' && !usage.peopleCountOther.trim()) errors.usageCountOther = 'נבחר "אחר" – השלימי פירוט קצר.';
  if (usage.location === 'אחר' && !usage.locationOther.trim()) errors.usageLocationOther = 'נבחר "אחר" – השלימי פירוט קצר.';
  if (usage.props.includes('אחר') && !usage.propsOther.trim()) errors.usagePropsOther = 'נבחר "אחר" – השלימי פירוט קצר.';
  if (usage.highlight.includes('אחר') && !usage.highlightOther.trim()) errors.usageHighlightOther = 'נבחר "אחר" – השלימי פירוט קצר.';
  if (usage.feeling === 'אחר' && !usage.feelingOther.trim()) errors.usageFeelingOther = 'נבחר "אחר" – השלימי פירוט קצר.';
  Object.assign(errors, validateSharedVisualPrompt({}));

  state.errors = errors;
  return errors;
}

function validateSharedVisualPrompt(errors = {}) {
  const shared = state.sharedVisualPrompt;
  if (shared.style.length < 1 || shared.style.length > 2) errors.sharedStyle = 'בחרי בין סגנון אחד לשניים.';
  if (!shared.realism) errors.sharedRealism = 'בחרי רמת ריאליזם.';
  if (shared.style.includes('אחר') && !shared.styleOther.trim()) errors.sharedStyleOther = 'נבחר "אחר" – השלימי פירוט קצר.';
  if (shared.realism === 'אחר' && !shared.realismOther.trim()) errors.sharedRealismOther = 'נבחר "אחר" – השלימי פירוט קצר.';
  if (shared.avoid.includes('אחר') && !shared.avoidOther.trim()) errors.sharedAvoidOther = 'נבחר "אחר" – השלימי פירוט קצר.';
  return errors;
}

function validatePrototype() {
  const errors = validateSharedVisualPrompt({});
  state.prototypeScreens.forEach((screen, idx) => {
    if (!screen.type) errors[`screenType${idx}`] = 'בחרי סוג מסך.';
    if (screen.type === 'אחר' && !screen.shortName.trim()) errors[`screenShortName${idx}`] = 'נבחר "אחר" – השלימי שם קצר.';
    if (!screen.view.trim()) errors[`screenView${idx}`] = 'תארי מה המשתמשת רואה.';
    if (!screen.action.trim()) errors[`screenAction${idx}`] = 'תארי מה המשתמשת עושה.';
    if (screen.components.length < 1 || screen.components.length > 5) errors[`screenComponents${idx}`] = 'בחרי בין רכיב אחד לחמישה.';
    if (screen.emphasis.length < 1 || screen.emphasis.length > 3) errors[`screenEmphasis${idx}`] = 'בחרי בין פריט אחד לשלושה.';
    if (screen.components.includes('אחר') && !screen.componentsOther.trim()) errors[`screenComponentsOther${idx}`] = 'נבחר "אחר" – השלימי רכיב נוסף.';
    if (screen.emphasis.includes('אחר') && !screen.emphasisOther.trim()) errors[`screenEmphasisOther${idx}`] = 'נבחר "אחר" – השלימי דגש נוסף.';
    if (productType === 'app' || productType === 'website') {
      if (!screen.viewerUnderstand.trim()) errors[`screenViewerUnderstand${idx}`] = 'תארי מה הצופה צריכה להבין מיד.';
      if (!screen.primaryFocus.trim()) errors[`screenPrimaryFocus${idx}`] = 'תארי את המוקד הראשי במסך.';
    }
  });

  if (productType === 'website') {
    if (!state.prototypeFlow.start) errors.flowStart = 'בחרי מסך התחלה.';
    if (!state.prototypeFlow.end) errors.flowEnd = 'בחרי מסך סיום.';
    if (!state.prototypeFlow.summary.trim()) errors.flowSummary = 'תארי את זרימת השימוש.';
    if (!state.prototypeFlow.hasBranch) errors.flowBranchToggle = 'בחרי האם קיימת הסתעפות.';
    if (state.prototypeFlow.hasBranch === 'כן' && !state.prototypeFlow.branch.trim()) errors.flowBranchText = 'תארי את ההסתעפות.';
  }

  state.errors = errors;
  return errors;
}

function getRequiredImageSlotKeys() {
  return ['visual_1', 'visual_2', 'visual_3'];
}

function validateImagesStep() {
  const errors = {};
  const requiredSlots = getRequiredImageSlotKeys();
  const hasUploading = requiredSlots.some((slotKey) => state.slotUploadStatus[slotKey] === 'uploading');
  if (hasUploading) errors.slotUploads = 'יש תמונה שעדיין עולה. חכי רגע ונסי שוב.';
  const missingSlots = requiredSlots.filter((slotKey) => !state.slotImages[slotKey]);
  if (!errors.slotUploads && missingSlots.length) errors.slotUploads = 'כדי להמשיך, צריך להעלות תמונה לכל אחד משלושת המסכים.';
  if (productType !== 'physical') {
    state.images.forEach((image, idx) => {
      image.screenRef = `${idx + 1}`;
    });
  }
  state.errors = errors;
  return errors;
}

function validateStep(step) {
  if (step === 1) return validateResearch();
  if (step === 2) return productType === 'physical' ? validatePhysicalPrompt() : validatePrototype();
  if (step === 3) return productType === 'physical' ? {} : validateImagesStep();
  return {};
}

function getWarningErrorsForStep(step) {
  const errors = validateStep(step);
  if (step === 2 && productType === 'physical') Object.assign(errors, validateImagesStep());
  if (errors.slotUploads && errors.slotUploads.includes('עדיין עולה')) return { blocking: errors, warning: {} };
  return { blocking: {}, warning: errors };
}

function moveToNextStep() {
  state.errors = {};
  state.visibleErrors = [];
  state.navErrorMessage = '';
  state.pendingWarningStep = null;
  try {
    persistSplitFlowState();
  } catch (err) {
    state.navErrorMessage = 'לא הצלחנו לשמור את ההתקדמות. נסי שוב.';
    render();
    return;
  }
  state.step = Math.min(MAX_STEP, state.step + 1);
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

const VALIDATION_ORDER = {
  1: activeQuestions.map(([key]) => key),
  2: productType === 'physical'
    ? ['mainAppearance', 'mainAppearanceOther', 'mainHighlight', 'mainHighlightOther', 'mainMaterial', 'mainMaterialOther', 'mainBackground', 'mainBackgroundOther', 'mainMessage', 'mainAngle', 'mainAngleOther', 'mainDescription', 'usageUser', 'usageUserOther', 'usageCount', 'usageCountOther', 'usageLocation', 'usageLocationOther', 'usageAction', 'usagePropsOther', 'usageHighlight', 'usageHighlightOther', 'usageTakeaway', 'usageFeeling', 'usageFeelingOther', 'sharedStyle', 'sharedStyleOther', 'sharedRealism', 'sharedRealismOther', 'sharedAvoidOther']
    : [
      ...state.prototypeScreens.flatMap((_, idx) => [`screenType${idx}`, `screenShortName${idx}`, `screenView${idx}`, `screenAction${idx}`, `screenComponents${idx}`, `screenComponentsOther${idx}`, `screenEmphasis${idx}`, `screenEmphasisOther${idx}`, `screenViewerUnderstand${idx}`, `screenPrimaryFocus${idx}`]),
      'flowStart', 'flowEnd', 'flowSummary', 'flowBranchToggle', 'flowBranchText', 'sharedStyle', 'sharedStyleOther', 'sharedRealism', 'sharedRealismOther', 'sharedAvoidOther'
    ],
  3: ['selectedScreens', ...state.images.flatMap((_, idx) => [`imageScreen${idx}`])]
};

function firstErrorKey(step, errors) {
  const ordered = VALIDATION_ORDER[step] || [];
  return ordered.find((key) => errors[key]) || Object.keys(errors)[0] || null;
}

function focusFirstInvalidField(step, errors) {
  const key = firstErrorKey(step, errors);
  if (!key) return;
  state.visibleErrors = Object.keys(errors);
  render();
  const field = root.querySelector(`[data-error-key="${key}"]`);
  if (!field) return;
  field.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const focusable = field.querySelector('textarea, input, select, button, [tabindex]');
  if (focusable) focusable.focus({ preventScroll: true });
}

function slots() {
  return getVisualSlots(posterSize, productType);
}


function promptLine(label, value, suffix = '.') {
  const text = typeof value === 'string' ? value.trim() : '';
  return text ? `${label}: ${text}${suffix}` : '';
}

function promptListLine(label, values) {
  const items = values.map((value) => (value || '').trim()).filter(Boolean);
  return items.length ? `${label}: ${items.join('; ')}.` : '';
}

function joinPromptLines(lines) {
  return lines.filter((line) => line !== '').join('\n');
}

function visualSettingLine(label, value) {
  const text = typeof value === 'string' ? value.trim() : '';
  return text ? `${label}: ${text}` : '';
}

function cleanPromptText(text) {
  return text
    .split('\n')
    .filter((line) => {
      const trimmed = line.trim();
      if (!trimmed) return true;
      if (/^[^:]+:\s*\.?$/.test(trimmed)) return false;
      if (/^[^:]+:\s*(;\s*)+\.?$/.test(trimmed)) return false;
      return true;
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
function basePromptContext(slot, imageRole) {
  return `Create a clear, high-quality poster-ready image based on the following project context and image-specific details.
Project: ${state.research.projectName}
Product type: ${PRODUCT_TITLE[requestedProductType] || PRODUCT_TITLE.website}
Project description: ${state.research.description}
Problem: ${state.research.problem}
Audience: ${state.research.audience}
Solution: ${state.research.solution}
Core value: ${state.research.value}
Requirements: ${state.research.requirements_1}; ${state.research.requirements_2}; ${state.research.requirements_3}
How it works: ${state.research.howItWorks_1}; ${state.research.howItWorks_2}; ${state.research.howItWorks_3}
Poster visual slot ratio: ${slot.width}:${slot.height}
Image role: ${imageRole}
Technical requirements (must follow): ${QUALITY_REQUIREMENTS}.`;
}

function sharedVisualPromptText() {
  const shared = state.sharedVisualPrompt;
  const styleText = resolveOtherList(shared.style, shared.styleOther).join(', ');
  const realismText = resolveOtherValue(shared.realism, shared.realismOther);
  const avoidText = resolveOtherList(shared.avoid, shared.avoidOther).join(', ');
  return `Shared visual settings for all images:
Visual style: ${styleText}
Realism level: ${realismText}
${visualSettingLine('Preferred colors', shared.colors)}
${visualSettingLine('Avoid', avoidText)}`;
}


function getDigitalScreenOnlyRequirements(type) {
  if (type !== 'app' && type !== 'website') return '';

  if (type === 'app') {
    return `CRITICAL — OUTPUT FORMAT REQUIREMENT:
Generate a vertical smartphone app image.
The smartphone must fill the entire image from edge to edge, like a close-up phone screen prepared for a poster.
The phone frame should be visible, with rounded corners and a clean modern look.
The app screen must appear inside the phone and fill almost all of the phone area.
Do not place the phone on a visible background.
Do not show hands, table, room, desk, floating icons, sparkle effects, decorative backdrop, or surrounding environment.
Do not create a small phone mockup floating in the center.
Do not leave empty margins around the device.
The final result must look like a close-up smartphone presentation image, not a floating mockup.`;
  }

  return `CRITICAL — OUTPUT FORMAT REQUIREMENT:
Generate a wide website screen image.
The website screen must fill the entire image from edge to edge.
Show the website as a clean, close-up horizontal screen presentation.
If a browser frame is shown, keep it minimal and integrated tightly with the screen.
Do not show a desk, room, laptop body, hands, decorative background, or surrounding environment.
Do not add gradient backdrops, sparkles, floating elements, or empty margins around the screen.
The final result must look like a clean wide website screen prepared for a poster, not a floating mockup.`;
}

function buildPhysicalPrompt(kind) {
  const slot = slots()[kind === 'main' ? 0 : 1] || slots()[0];
  const data = state.physicalPrompt[kind];
  const sharedBlock = sharedVisualPromptText();

  if (kind === 'main') {
    const appearanceText = resolveOtherValue(data.appearance, data.appearanceOther);
    const highlightText = resolveOtherList(data.highlight, data.highlightOther).join(', ');
    const materialText = resolveOtherValue(data.material, data.materialOther);
    const backgroundText = resolveOtherValue(data.background, data.backgroundOther);
    const angleText = resolveOtherValue(data.angle, data.angleOther);
    const shared = state.sharedVisualPrompt;
    const styleText = resolveOtherList(shared.style, shared.styleOther).join(', ');
    const realismText = resolveOtherValue(shared.realism, shared.realismOther);
    const avoidText = resolveOtherList(shared.avoid, shared.avoidOther).join(', ');
    return cleanPromptText(`Create a clear, high-quality, poster-ready image based on the following project context.

Project name: ${state.research.projectName}
Product type: Physical product
Description: ${state.research.description}
Problem: ${state.research.problem}
Audience: ${state.research.audience}
Solution: ${state.research.solution}
Value: ${state.research.value}
Requirements: ${state.research.requirements_1}; ${state.research.requirements_2}; ${state.research.requirements_3}
How it works: ${state.research.howItWorks_1}; ${state.research.howItWorks_2}; ${state.research.howItWorks_3}

Output aspect ratio: 1:1 square.
Image role: This is the main product image for the poster.

Technical requirements:
Create a clean, sharp, high-resolution image suitable for a professional poster.
The product must be the clear main focus of the image.
The composition must work well in a square format.
Show the product clearly and prominently, with clean spacing around it.
Use a professional, polished, realistic presentation.
Avoid clutter, unnecessary props, distorted shapes, distorted proportions, fake branding, real brand logos, long text, or busy backgrounds.

Shared visual settings for all images:
Visual style: ${styleText}
Realism level: ${realismText}
${visualSettingLine('Preferred colors', shared.colors)}
${visualSettingLine('Avoid', avoidText)}

Image-specific details:
The product appears as: ${appearanceText}.
${data.mainMessage.trim() ? `Main visual message: At first glance, the viewer should immediately understand that ${data.mainMessage.trim()}.` : ''}
What should stand out most: ${highlightText}.
Material / texture: ${materialText}.
Preferred view angle: ${angleText}.
Background: ${backgroundText}.
${promptLine('The image must clearly show', data.description)}
Functional clarity: The product should look realistic, usable, and clearly designed for its purpose.`);
  }

  const props = resolveOtherList(data.props, data.propsOther).join(', ');
  const userText = resolveOtherValue(data.user, data.userOther);
  const countText = resolveOtherValue(data.peopleCount, data.peopleCountOther);
  const locationText = resolveOtherValue(data.location, data.locationOther);
  const highlightText = resolveOtherList(data.highlight, data.highlightOther).join(', ');
  const feelingText = resolveOtherValue(data.feeling, data.feelingOther);
  const shared = state.sharedVisualPrompt;
  const styleText = resolveOtherList(shared.style, shared.styleOther).join(', ');
  const realismText = resolveOtherValue(shared.realism, shared.realismOther);
  const avoidText = resolveOtherList(shared.avoid, shared.avoidOther).join(', ');
  return cleanPromptText(`Create a clear, high-quality, poster-ready image based on the following project context.

Project name: ${state.research.projectName}
Product type: Physical product
Description: ${state.research.description}
Problem: ${state.research.problem}
Audience: ${state.research.audience}
Solution: ${state.research.solution}
Value: ${state.research.value}
Requirements: ${state.research.requirements_1}; ${state.research.requirements_2}; ${state.research.requirements_3}
How it works: ${state.research.howItWorks_1}; ${state.research.howItWorks_2}; ${state.research.howItWorks_3}

Output aspect ratio: 1:1 square.
Image role: This is a usage image that demonstrates interaction with the product.

Technical requirements:
Create a clean, sharp, high-resolution image suitable for a professional poster.
The image must clearly show how the product is used in a real and understandable situation.
The composition must work well in a square format.
The interaction should be readable immediately at first glance.
The product must remain clearly visible and must not be hidden by hands, clothing, or background objects.
Use a natural and believable user interaction.
Avoid clutter, unnecessary objects, distorted hands, distorted faces, fake branding, real brand logos, long text, or messy backgrounds.

Shared visual settings for all images:
Visual style: ${styleText}
Realism level: ${realismText}
${visualSettingLine('Preferred colors', shared.colors)}
${visualSettingLine('Avoid', avoidText)}

Image-specific details:
Who is using the product: ${userText}.
Number of people: ${countText}.
Location: ${locationText}.
Action shown: ${data.action}.
${promptLine('Additional objects', props)}
Main visual message: At first glance, the viewer should immediately understand how the user interacts with the product and why it is useful.
What should stand out most: ${highlightText}.
What the viewer should understand: ${data.takeaway}.
Desired feeling: ${feelingText}.
Functional clarity: The action must look natural, realistic, and easy to understand.`);
}

function buildDigitalPrompt(index) {
  const slot = slots()[index] || slots()[0];
  const mappedScreenRef = index + 1;
  const screen = state.prototypeScreens[mappedScreenRef - 1];
  const flowParts = [];
  if (productType === 'website') {
    if (state.prototypeFlow.start && state.prototypeFlow.end) {
      flowParts.push(`Starts with ${state.prototypeFlow.start} and ends with ${state.prototypeFlow.end}.`);
    }
    if (state.prototypeFlow.summary.trim()) flowParts.push(`Flow summary: ${state.prototypeFlow.summary.trim()}.`);
    if (state.prototypeFlow.hasBranch === 'כן' && state.prototypeFlow.branch.trim()) {
      flowParts.push(`Branching path: ${state.prototypeFlow.branch.trim()}.`);
    }
    if (state.prototypeFlow.hasBranch === 'לא') flowParts.push('No branching path.');
  }
  const flowLine = flowParts.join(' ');
  const emphasisText = resolveOtherList(screen?.emphasis || [], screen?.emphasisOther || '').join(', ');
  const screenType = resolveOtherValue(screen?.type || '', screen?.shortName || '');
  const screenComponents = resolveOtherList(screen?.components || [], screen?.componentsOther || '').join(', ');
  const screenOnlyRequirements = getDigitalScreenOnlyRequirements(productType);
  const shared = state.sharedVisualPrompt;
  const styleText = resolveOtherList(shared.style, shared.styleOther).join(', ');
  const avoidText = resolveOtherList(shared.avoid, shared.avoidOther).join(', ');

  if (productType === 'app') {
    return cleanPromptText(`${screenOnlyRequirements}

Create a clear, high-quality, poster-ready image based on the following project context.

Project name: ${state.research.projectName}
Product type: Mobile app
Description: ${state.research.description}
Problem: ${state.research.problem}
Audience: ${state.research.audience}
Solution: ${state.research.solution}
Value: ${state.research.value}
Requirements: ${state.research.requirements_1}; ${state.research.requirements_2}; ${state.research.requirements_3}
How it works: ${state.research.howItWorks_1}; ${state.research.howItWorks_2}; ${state.research.howItWorks_3}

Output aspect ratio: 9:16 vertical.
Image role: This is app screen number ${index + 1} for the poster.

Technical requirements:
Create a clean, sharp, high-resolution mobile app screen suitable for a professional poster.
The screen must be clear, readable, and visually focused.
Use a clean, modern, realistic UI.
Use only short readable interface text.
Avoid long paragraphs, tiny unreadable labels, cluttered layouts, fake branding, real brand logos, and too many interface elements.
The screen should feel realistic, functional, and easy to understand.

Shared visual settings for all images:
Visual style: ${styleText}
Realism level: Clean realistic mobile UI inside a smartphone frame
${visualSettingLine('Preferred colors', shared.colors)}
${visualSettingLine('Avoid', avoidText)}

Screen-specific details:
${promptLine('Screen represented', screenType)}
What the user sees: ${screen?.view || ''}.
What the user does: ${screen?.action || ''}.
Important components: ${screenComponents}.
What should stand out: ${emphasisText}.
What the viewer should immediately understand: ${screen?.viewerUnderstand || ''}.
Primary focal point: ${screen?.primaryFocus || ''}.
${promptLine('Secondary elements', screen?.secondaryElements || '')}
UI hierarchy: Make the primary action visually dominant and supporting information secondary.
Functional clarity: The interface must look realistic, well-organized, and clearly usable.`);
  }

  return cleanPromptText(`${screenOnlyRequirements}

Create a clear, high-quality, poster-ready image based on the following project context.

Project name: ${state.research.projectName}
Product type: Website
Description: ${state.research.description}
Problem: ${state.research.problem}
Audience: ${state.research.audience}
Solution: ${state.research.solution}
Value: ${state.research.value}
Requirements: ${state.research.requirements_1}; ${state.research.requirements_2}; ${state.research.requirements_3}
How it works: ${state.research.howItWorks_1}; ${state.research.howItWorks_2}; ${state.research.howItWorks_3}

Output aspect ratio: 16:9 horizontal.
Image role: This is website screen number ${index + 1} for the poster.

Technical requirements:
Create a clean, sharp, high-resolution website screen suitable for a professional poster.
The screen must be clear, readable, and visually structured.
Use a clean, modern, realistic website layout.
Use only short readable interface text.
Avoid long paragraphs, tiny unreadable labels, cluttered layouts, fake branding, real brand logos, and too many interface elements.
The page should feel realistic, functional, and easy to understand.

Shared visual settings for all images:
Visual style: ${styleText}
Realism level: Clean realistic website UI
${visualSettingLine('Preferred colors', shared.colors)}
${visualSettingLine('Avoid', avoidText)}

Screen-specific details:
${promptLine('Screen represented', screenType)}
What the user sees: ${screen?.view || ''}.
What the user does: ${screen?.action || ''}.
Important components: ${screenComponents}.
What should stand out: ${emphasisText}.
What the viewer should immediately understand: ${screen?.viewerUnderstand || ''}.
${promptLine('User flow', flowLine)}
Primary focal point: ${screen?.primaryFocus || ''}.
${promptLine('Secondary elements', screen?.secondaryElements || '')}
UI hierarchy: Make the primary action or key content area visually dominant and supporting information secondary.
Functional clarity: The interface must look realistic, well-organized, and clearly usable.`);
}

function normalizeAppImageMapping() {
  if (productType !== 'app') return;
  state.images.forEach((image, index) => {
    image.screenRef = `${index + 1}`;
  });
}

function buildCurrentPosterProject() {
  const contentValues = buildPosterContentValues();
  const stored = loadProject(schoolSlug) || {};
  const selectedBackground = activeBackgrounds.find((bg) => bg.path === state.design.background);
  const nextFieldSettings = Object.fromEntries(
    FIELD_DEFINITIONS.map((field) => [
      field.id,
      {
        ...(stored.fieldSettings?.[field.id] || {}),
        fontFamily: state.design.titleFont,
        color: state.design.textColor,
        borderRadius: state.design.shape
      }
    ])
  );

  return {
    ...stored,
    posterSize: stored.posterSize || posterSize,
    productType,
    school_slug: schoolSlug,
    background: state.design.background || null,
    backgroundId: selectedBackground?.id || stored.backgroundId || null,
    backgroundPath: state.design.background || stored.backgroundPath || null,
    slotImages: { ...state.slotImages },
    fieldSettings: nextFieldSettings,
    titleStyle: {
      fontFamily: state.design.titleFont,
      color: state.design.titleColor,
      textColor: state.design.textColor,
      titleReadabilityEffect: state.design.titleReadabilityEffect || 'none'
    },
    contentValues,
    splitFlowState: {
      productType,
      step: state.step,
      research: { ...state.research },
      sharedVisualPrompt: JSON.parse(JSON.stringify(state.sharedVisualPrompt)),
      physicalPrompt: JSON.parse(JSON.stringify(state.physicalPrompt)),
      prototypeScreens: JSON.parse(JSON.stringify(state.prototypeScreens)),
      prototypeFlow: { ...state.prototypeFlow },
      images: JSON.parse(JSON.stringify(state.images)),
      design: { ...state.design }
    }
  };
}

function seedPosterBuilderState() {
  const project = buildCurrentPosterProject();
  saveProject(project);
}

function getScopedContextStorageKey() {
  if (requestedPosterId) return `poster_ctx:${schoolSlug}:poster:${requestedPosterId}`;
  if (requestedGroupCode) return `poster_ctx:${schoolSlug}:group:${requestedGroupCode}`;
  return '';
}

function clearLocalPosterContextKeys() {
  const scopedContextKey = getScopedContextStorageKey();
  Object.keys(localStorage).forEach((key) => {
    if (key.startsWith(CONTEXT_STORAGE_PREFIX)) localStorage.removeItem(key);
    if (scopedContextKey && key.startsWith('poster_ctx:') && key !== scopedContextKey) localStorage.removeItem(key);
  });
}

function clearPosterLocalWorkData() {
  clearLocalPosterContextKeys();
  clearProject(schoolSlug);
  localStorage.removeItem(SUBMISSION_ID_KEY);
}
function removeFreshParamsFromUrl() {
  if (!freshStartRequested) return;
  const nextUrl = new URL(window.location.href);
  nextUrl.searchParams.delete('fresh');
  nextUrl.searchParams.delete('start');
  history.replaceState({}, '', `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`);
}

function initializeFreshStartIfRequested() {
  if (!freshStartRequested) return;
  const stored = loadProject(schoolSlug) || {};
  const cleanedSplitFlowState = {
    ...(stored.splitFlowState || {}),
    productType,
    step: 1
  };
  delete cleanedSplitFlowState.submissionId;

  const nextProject = {
    ...stored,
    productType,
    school_slug: schoolSlug,
    splitFlowState: cleanedSplitFlowState
  };
  delete nextProject.submissionId;
  saveProject(nextProject);
  localStorage.removeItem(SUBMISSION_ID_KEY);
  localStorage.removeItem(SCOPED_SUBMISSION_ID_KEY);
  state.step = 1;
  removeFreshParamsFromUrl();
}

function resetLocalWorkAndReload() {
  if (inResearch) { location.reload(); return; }
  clearPosterLocalWorkData();
  const nextUrl = new URL(window.location.href);
  nextUrl.searchParams.delete('fresh');
  nextUrl.searchParams.delete('start');
  const msg = hasScopedPosterContext
    ? 'הנתונים המקומיים נוקו. הנתונים השמורים של הקבוצה נטענו מחדש.'
    : 'הנתונים המקומיים נוקו.';
  nextUrl.searchParams.set('local_reset_msg', msg);
  window.location.href = `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`;
}

async function submitPoster() {
  if (state.submitStatus === 'sending') return;
  state.submitStatus = 'sending';
  state.submitMessage = '';
  render();

  try {
    const baseProject = buildCurrentPosterProject();
    if (inResearch) {
      research.save(baseProject);
      const saved = await research.flush();
      state.submitStatus = saved ? 'success' : 'error';
      state.submitMessage = saved ? 'הפוסטר נשמר בקבוצה.' : 'לא הצלחנו לשמור את הפוסטר.';
      render();
      return;
    }
    const existingIdFromKey = localStorage.getItem(SCOPED_SUBMISSION_ID_KEY) || localStorage.getItem(SUBMISSION_ID_KEY);
    const existingIdFromProject = baseProject?.submissionId || loadProject(schoolSlug)?.submissionId || null;
    const existingId = existingIdFromKey || existingIdFromProject;

    if (existingId) {
      const projectForUpdate = { ...baseProject, submissionId: existingId };
      await updatePosterSubmission(existingId, projectForUpdate);
      localStorage.setItem(SCOPED_SUBMISSION_ID_KEY, existingId);
      saveProject(projectForUpdate);
      state.submitStatus = 'success';
      state.submitMessage = 'הפוסטר עודכן בהצלחה.';
    } else {
      const newId = await createPosterSubmission(baseProject);
      const projectForCreate = newId ? { ...baseProject, submissionId: newId } : baseProject;
      if (newId) localStorage.setItem(SCOPED_SUBMISSION_ID_KEY, newId);
      saveProject(projectForCreate);
      state.submitStatus = 'success';
      state.submitMessage = 'הפוסטר נשלח בהצלחה.';
    }
  } catch (err) {
    state.submitStatus = 'error';
    state.submitMessage = 'לא הצלחנו לשלוח את הפוסטר. נסו שוב.';
  }
  render();
}

function renderError(key) {
  return state.errors[key] && state.visibleErrors.includes(key) ? `<small class="split-error">${state.errors[key]}</small>` : '';
}
function fieldClass(key) { return `split-field ${state.errors[key] && state.visibleErrors.includes(key) ? 'error' : ''}`; }

function renderTags(tagName, options, selected, max) {
  return `<div class="split-tags">${options.map((option) => {
    const active = selected.includes(option);
    return `<button type="button" class="split-tag ${active ? 'active' : ''}" data-tag="${tagName}" data-value="${escapeHtml(option)}" data-max="${max}">${option}</button>`;
  }).join('')}</div>`;
}

const STEP1_BOTTOM_KEYS = ['value', 'feedbackReceived', 'improvementsAfterFeedback'];

function fieldSizeClass(max) {
  if (max <= 80)  return 'short-field';
  if (max <= 130) return 'medium-field';
  return 'long-field';
}

function renderResearchField([key, label, max]) {
  const value = state.research[key] || '';
  const rows  = max <= 80 ? 1 : max <= 130 ? 2 : 3;
  const sc    = fieldSizeClass(max);
  return `<label class="${fieldClass(key)} ${sc}" data-error-key="${key}">
    <span>${label} <em>*</em></span>
    <textarea data-research="${key}" maxlength="${max}" rows="${rows}" placeholder="כתבי כאן" dir="rtl">${escapeHtml(value)}</textarea>
    ${renderCounter(value, max)}
    ${renderError(key)}
  </label>`;
}

function renderStep1() {
  const mainFields = activeQuestions.filter(([key]) => !STEP1_BOTTOM_KEYS.includes(key));
  const bottomFields = activeQuestions.filter(([key]) => STEP1_BOTTOM_KEYS.includes(key));
  return `
    <article class="split-card">${mainFields.map(renderResearchField).join('')}</article>
    <article class="split-card">
      <h3>ערך, משוב ושיפורים</h3>
      ${bottomFields.map(renderResearchField).join('')}
      <div style="margin-top:8px;display:flex;justify-content:flex-start">
        <button type="button" class="split-btn ghost split-compact-btn" data-clear-local-work>ניקוי נתוני עבודה קודמת</button>
      </div>
    </article>`;
}

function renderSharedVisualSection() {
  const shared = state.sharedVisualPrompt;
  return `
    <article class="split-card">
      <h3>הגדרות עיצוב לכל התמונות</h3>
      <div class="${fieldClass('sharedStyle')}" data-error-key="sharedStyle"><span>באיזה סגנון חזותי להשתמש בכל התמונות? <em>*</em></span>${renderTags('shared-style', STYLE_OPTIONS, shared.style, 2)}${renderError('sharedStyle')}</div>
      ${shared.style.includes('אחר') ? `<label class="${fieldClass('sharedStyleOther')}" data-error-key="sharedStyleOther"><span>אם נבחר \"אחר\" – פירוט</span><input data-shared="styleOther" maxlength="60" value="${escapeHtml(shared.styleOther)}"/>${renderCounter(shared.styleOther, 60)}${renderError('sharedStyleOther')}</label>` : ''}
      <label class="${fieldClass('sharedRealism')}" data-error-key="sharedRealism"><span>מה רמת הריאליזם הרצויה? <em>*</em></span><select data-shared="realism"><option value="">בחרי</option>${REALISM_OPTIONS.map((o) => `<option ${shared.realism === o ? 'selected' : ''}>${o}</option>`).join('')}</select>${renderError('sharedRealism')}</label>
      ${shared.realism === 'אחר' ? `<label class="${fieldClass('sharedRealismOther')}" data-error-key="sharedRealismOther"><span>אם נבחר \"אחר\" – פירוט</span><input data-shared="realismOther" maxlength="60" value="${escapeHtml(shared.realismOther)}"/>${renderCounter(shared.realismOther, 60)}${renderError('sharedRealismOther')}</label>` : ''}
      <label class="split-field"><span>האם יש צבעים או צבעוניות שחשוב לשמור?</span><input data-shared="colors" maxlength="80" value="${escapeHtml(shared.colors)}"/>${renderCounter(shared.colors, 80)}</label>
      <div class="split-field"><span>מה חשוב שלא יופיע בתמונות?</span>${renderTags('shared-avoid', AVOID_OPTIONS, shared.avoid, 4)}</div>
      ${shared.avoid.includes('אחר') ? `<label class="${fieldClass('sharedAvoidOther')}" data-error-key="sharedAvoidOther"><span>אם נבחר \"אחר\" – פירוט</span><input data-shared="avoidOther" maxlength="80" value="${escapeHtml(shared.avoidOther)}"/>${renderCounter(shared.avoidOther, 80)}${renderError('sharedAvoidOther')}</label>` : ''}
    </article>`;
}

function renderPrototypeScreens() {
  return state.prototypeScreens.map((screen, index) => `
    <article class="split-card">
      <h3>כרטיס מסך ${screen.number}</h3>
      <label class="${fieldClass(`screenType${index}`)}" data-error-key="screenType${index}"><span>מה סוג המסך? <em>*</em></span><select data-screen="${index}" data-key="type"><option value="">בחרי</option>${SCREEN_TYPE_OPTIONS.map((option) => `<option ${screen.type === option ? 'selected' : ''}>${option}</option>`).join('')}</select>${renderError(`screenType${index}`)}</label>
      ${screen.type === 'אחר' ? `<label class="${fieldClass(`screenShortName${index}`)}" data-error-key="screenShortName${index}"><span>אם נבחר \"אחר\" – שם קצר למסך <em>*</em></span><input data-screen="${index}" data-key="shortName" maxlength="30" value="${escapeHtml(screen.shortName)}" />${renderCounter(screen.shortName, 30)}${renderError(`screenShortName${index}`)}</label>` : ''}
      <label class="${fieldClass(`screenView${index}`)}" data-error-key="screenView${index}"><span>מה המשתמשת רואה במסך? <em>*</em></span><textarea data-screen="${index}" data-key="view" maxlength="220">${escapeHtml(screen.view)}</textarea>${renderCounter(screen.view, 220)}${renderError(`screenView${index}`)}</label>
      <label class="${fieldClass(`screenAction${index}`)}" data-error-key="screenAction${index}"><span>מה המשתמשת עושה במסך? <em>*</em></span><textarea data-screen="${index}" data-key="action" maxlength="220">${escapeHtml(screen.action)}</textarea>${renderCounter(screen.action, 220)}${renderError(`screenAction${index}`)}</label>
      <div class="${fieldClass(`screenComponents${index}`)}" data-error-key="screenComponents${index}"><span>אילו רכיבים חייבים להופיע? <em>*</em></span>${renderTags(`components-${index}`, COMPONENT_OPTIONS, screen.components, 5)}${renderError(`screenComponents${index}`)}</div>
      ${screen.components.includes('אחר') ? `<label class="${fieldClass(`screenComponentsOther${index}`)}" data-error-key="screenComponentsOther${index}"><span>אם נבחר \"אחר\" – פירוט רכיב נוסף <em>*</em></span><input data-screen="${index}" data-key="componentsOther" maxlength="60" value="${escapeHtml(screen.componentsOther)}" />${renderCounter(screen.componentsOther, 60)}${renderError(`screenComponentsOther${index}`)}</label>` : ''}
      <div class="${fieldClass(`screenEmphasis${index}`)}" data-error-key="screenEmphasis${index}"><span>מה חשוב שיבלוט? <em>*</em></span>${renderTags(`emphasis-${index}`, EMPHASIS_OPTIONS, screen.emphasis, 3)}${renderError(`screenEmphasis${index}`)}</div>
      ${screen.emphasis.includes('אחר') ? `<label class="${fieldClass(`screenEmphasisOther${index}`)}" data-error-key="screenEmphasisOther${index}"><span>אם נבחר \"אחר\" – פירוט דגש נוסף <em>*</em></span><input data-screen="${index}" data-key="emphasisOther" maxlength="60" value="${escapeHtml(screen.emphasisOther)}" />${renderCounter(screen.emphasisOther, 60)}${renderError(`screenEmphasisOther${index}`)}</label>` : ''}
      ${(productType === 'app' || productType === 'website') ? `
      <label class="${fieldClass(`screenViewerUnderstand${index}`)}" data-error-key="screenViewerUnderstand${index}"><span>מה הצופה צריכה להבין מיד? <em>*</em></span><textarea data-screen="${index}" data-key="viewerUnderstand" maxlength="160">${escapeHtml(screen.viewerUnderstand)}</textarea>${renderCounter(screen.viewerUnderstand, 160)}${renderError(`screenViewerUnderstand${index}`)}</label>
      <label class="${fieldClass(`screenPrimaryFocus${index}`)}" data-error-key="screenPrimaryFocus${index}"><span>מהו המוקד הראשי במסך? <em>*</em></span><input data-screen="${index}" data-key="primaryFocus" maxlength="100" value="${escapeHtml(screen.primaryFocus)}" />${renderCounter(screen.primaryFocus, 100)}${renderError(`screenPrimaryFocus${index}`)}</label>
      <label class="split-field"><span>אלמנטים משניים</span><input data-screen="${index}" data-key="secondaryElements" maxlength="100" value="${escapeHtml(screen.secondaryElements)}" />${renderCounter(screen.secondaryElements, 100)}</label>
      ` : ''}
    </article>
  `).join('');
}

function renderStep2Physical() {
  const { main, usage } = state.physicalPrompt;
  return `
    <article class="split-card">
      <h3>כרטיס תמונה ראשית</h3>
      <label class="${fieldClass('mainAppearance')}" data-error-key="mainAppearance"><span>איך המוצר מופיע? <em>*</em></span><select data-physical="main" data-key="appearance"><option value="">בחרי</option>${PHYSICAL_MAIN_OPTIONS.appearance.map((o) => `<option ${main.appearance === o ? 'selected' : ''}>${o}</option>`).join('')}</select>${renderError('mainAppearance')}</label>
      ${main.appearance === 'אחר' ? `<label class="${fieldClass('mainAppearanceOther')}" data-error-key="mainAppearanceOther"><span>אם נבחר \"אחר\" – פירוט</span><input data-physical="main" data-key="appearanceOther" maxlength="60" value="${escapeHtml(main.appearanceOther)}"/>${renderCounter(main.appearanceOther, 60)}${renderError('mainAppearanceOther')}</label>` : ''}
      <div class="${fieldClass('mainHighlight')}" data-error-key="mainHighlight"><span>מה חשוב שיבלוט? <em>*</em></span>${renderTags('main-highlight', PHYSICAL_MAIN_OPTIONS.highlight, main.highlight, 3)}${renderError('mainHighlight')}</div>
      ${main.highlight.includes('אחר') ? `<label class="${fieldClass('mainHighlightOther')}" data-error-key="mainHighlightOther"><span>אם נבחר \"אחר\" – פירוט</span><input data-physical="main" data-key="highlightOther" maxlength="60" value="${escapeHtml(main.highlightOther)}"/>${renderCounter(main.highlightOther, 60)}${renderError('mainHighlightOther')}</label>` : ''}
      <label class="${fieldClass('mainMaterial')}" data-error-key="mainMaterial"><span>חומר / מרקם המוצר <em>*</em></span><select data-physical="main" data-key="material"><option value="">בחרי</option>${PHYSICAL_MAIN_OPTIONS.material.map((o) => `<option ${main.material === o ? 'selected' : ''}>${o}</option>`).join('')}</select>${renderError('mainMaterial')}</label>
      ${main.material === 'אחר' ? `<label class="${fieldClass('mainMaterialOther')}" data-error-key="mainMaterialOther"><span>אם נבחר \"אחר\" – פירוט</span><input data-physical="main" data-key="materialOther" maxlength="60" value="${escapeHtml(main.materialOther)}"/>${renderCounter(main.materialOther, 60)}${renderError('mainMaterialOther')}</label>` : ''}
      <label class="${fieldClass('mainBackground')}" data-error-key="mainBackground"><span>רקע רצוי <em>*</em></span><select data-physical="main" data-key="background"><option value="">בחרי</option>${PHYSICAL_MAIN_OPTIONS.background.map((o) => `<option ${main.background === o ? 'selected' : ''}>${o}</option>`).join('')}</select>${renderError('mainBackground')}</label>
      ${main.background === 'אחר' ? `<label class="${fieldClass('mainBackgroundOther')}" data-error-key="mainBackgroundOther"><span>אם נבחר \"אחר\" – פירוט</span><input data-physical="main" data-key="backgroundOther" maxlength="60" value="${escapeHtml(main.backgroundOther)}"/>${renderCounter(main.backgroundOther, 60)}${renderError('mainBackgroundOther')}</label>` : ''}
      <label class="${fieldClass('mainMessage')}" data-error-key="mainMessage"><span>מה המסר המרכזי? <em>*</em></span><textarea data-physical="main" data-key="mainMessage" maxlength="160">${escapeHtml(main.mainMessage)}</textarea>${renderCounter(main.mainMessage, 160)}${renderError('mainMessage')}</label>
      <label class="${fieldClass('mainAngle')}" data-error-key="mainAngle"><span>זווית צילום מועדפת <em>*</em></span><select data-physical="main" data-key="angle"><option value="">בחרי</option>${PHYSICAL_MAIN_OPTIONS.angle.map((o) => `<option ${main.angle === o ? 'selected' : ''}>${o}</option>`).join('')}</select>${renderError('mainAngle')}</label>
      ${main.angle === 'אחר' ? `<label class="${fieldClass('mainAngleOther')}" data-error-key="mainAngleOther"><span>אם נבחר \"אחר\" – פירוט</span><input data-physical="main" data-key="angleOther" maxlength="60" value="${escapeHtml(main.angleOther)}"/>${renderCounter(main.angleOther, 60)}${renderError('mainAngleOther')}</label>` : ''}
      <label class="${fieldClass('mainDescription')}" data-error-key="mainDescription"><span>מה צריך לראות בתמונה? <em>*</em></span><textarea data-physical="main" data-key="description" maxlength="220">${escapeHtml(main.description)}</textarea>${renderCounter(main.description, 220)}${renderError('mainDescription')}</label>
    </article>

    <article class="split-card">
      <h3>כרטיס תמונת שימוש</h3>
      <label class="${fieldClass('usageUser')}" data-error-key="usageUser"><span>מי משתמשת במוצר? <em>*</em></span><select data-physical="usage" data-key="user"><option value="">בחרי</option>${PHYSICAL_USAGE_OPTIONS.user.map((o) => `<option ${usage.user === o ? 'selected' : ''}>${o}</option>`).join('')}</select>${renderError('usageUser')}</label>
      ${usage.user === 'אחר' ? `<label class="${fieldClass('usageUserOther')}" data-error-key="usageUserOther"><span>אם נבחר \"אחר\" – פירוט</span><input data-physical="usage" data-key="userOther" maxlength="60" value="${escapeHtml(usage.userOther)}" />${renderCounter(usage.userOther, 60)}${renderError('usageUserOther')}</label>` : ''}
      <label class="${fieldClass('usageCount')}" data-error-key="usageCount"><span>כמה אנשים בתמונה? <em>*</em></span><select data-physical="usage" data-key="peopleCount"><option value="">בחרי</option>${PHYSICAL_USAGE_OPTIONS.peopleCount.map((o) => `<option ${usage.peopleCount === o ? 'selected' : ''}>${o}</option>`).join('')}</select>${renderError('usageCount')}</label>
      ${usage.peopleCount === 'אחר' ? `<label class="${fieldClass('usageCountOther')}" data-error-key="usageCountOther"><span>אם נבחר \"אחר\" – פירוט</span><input data-physical="usage" data-key="peopleCountOther" maxlength="60" value="${escapeHtml(usage.peopleCountOther)}" />${renderCounter(usage.peopleCountOther, 60)}${renderError('usageCountOther')}</label>` : ''}
      <label class="${fieldClass('usageLocation')}" data-error-key="usageLocation"><span>איפה מתרחש השימוש? <em>*</em></span><select data-physical="usage" data-key="location"><option value="">בחרי</option>${PHYSICAL_USAGE_OPTIONS.location.map((o) => `<option ${usage.location === o ? 'selected' : ''}>${o}</option>`).join('')}</select>${renderError('usageLocation')}</label>
      ${usage.location === 'אחר' ? `<label class="${fieldClass('usageLocationOther')}" data-error-key="usageLocationOther"><span>אם נבחר \"אחר\" – פירוט</span><input data-physical="usage" data-key="locationOther" maxlength="60" value="${escapeHtml(usage.locationOther)}" />${renderCounter(usage.locationOther, 60)}${renderError('usageLocationOther')}</label>` : ''}
      <label class="${fieldClass('usageAction')}" data-error-key="usageAction"><span>מה הפעולה המוצגת? <em>*</em></span><textarea data-physical="usage" data-key="action" maxlength="220">${escapeHtml(usage.action)}</textarea>${renderCounter(usage.action, 220)}${renderError('usageAction')}</label>
      <div class="split-field"><span>אילו חפצים נוספים צריכים להופיע?</span>${renderTags('usage-props', PHYSICAL_USAGE_OPTIONS.props, usage.props, 4)}</div>
      ${usage.props.includes('אחר') ? `<label class="${fieldClass('usagePropsOther')}" data-error-key="usagePropsOther"><span>פירוט נוסף לחפצים</span><input data-physical="usage" data-key="propsOther" maxlength="80" value="${escapeHtml(usage.propsOther)}" />${renderCounter(usage.propsOther, 80)}${renderError('usagePropsOther')}</label>` : ''}
      <div class="${fieldClass('usageHighlight')}" data-error-key="usageHighlight"><span>מה צריך לבלוט? <em>*</em></span>${renderTags('usage-highlight', PHYSICAL_USAGE_OPTIONS.highlight, usage.highlight, 3)}${renderError('usageHighlight')}</div>
      ${usage.highlight.includes('אחר') ? `<label class="${fieldClass('usageHighlightOther')}" data-error-key="usageHighlightOther"><span>אם נבחר \"אחר\" – פירוט</span><input data-physical="usage" data-key="highlightOther" maxlength="60" value="${escapeHtml(usage.highlightOther)}" />${renderCounter(usage.highlightOther, 60)}${renderError('usageHighlightOther')}</label>` : ''}
      <label class="${fieldClass('usageTakeaway')}" data-error-key="usageTakeaway"><span>מה חשוב שהצופה תבין? <em>*</em></span><textarea data-physical="usage" data-key="takeaway" maxlength="220">${escapeHtml(usage.takeaway)}</textarea>${renderCounter(usage.takeaway, 220)}${renderError('usageTakeaway')}</label>
      <label class="${fieldClass('usageFeeling')}" data-error-key="usageFeeling"><span>תחושה רצויה <em>*</em></span><select data-physical="usage" data-key="feeling"><option value="">בחרי</option>${PHYSICAL_USAGE_OPTIONS.feeling.map((o) => `<option ${usage.feeling === o ? 'selected' : ''}>${o}</option>`).join('')}</select>${renderError('usageFeeling')}</label>
      ${usage.feeling === 'אחר' ? `<label class="${fieldClass('usageFeelingOther')}" data-error-key="usageFeelingOther"><span>אם נבחר "אחר" – פירוט</span><input data-physical="usage" data-key="feelingOther" maxlength="60" value="${escapeHtml(usage.feelingOther)}" />${renderCounter(usage.feelingOther, 60)}${renderError('usageFeelingOther')}</label>` : ''}
    </article>
    ${renderSharedVisualSection()}`;
}

function getSlotDefs() {
  if (productType === 'physical') {
    return [
      { key: 'visual_1', label: 'תמונה ראשית' },
      { key: 'visual_2', label: 'תמונת שימוש' }
    ];
  }
  return [
    { key: 'visual_1', label: 'מסך 1' },
    { key: 'visual_2', label: 'מסך 2' },
    { key: 'visual_3', label: 'מסך 3' }
  ];
}

function renderSlotUploads() {
  const slotDefs = getSlotDefs();
  const hasSlotUploadError = Boolean(state.visibleErrors.includes('slotUploads') && state.errors.slotUploads);
  return `
    <article class="split-card">
      <h3>העלאת תמונות לפוסטר</h3>
      <p style="margin:0;font-size:14px;color:#4b5563;line-height:1.6">לאחר יצירת התמונות בעזרת הפרומפטים למעלה, העלי אותן כאן כדי שיופיעו ישירות בפוסטר.</p>
      ${hasSlotUploadError ? `<p class="split-upload-error">${escapeHtml(state.errors.slotUploads)}</p>` : ''}
      <div style="display:flex;flex-direction:column;gap:8px">
        ${slotDefs.map((slot) => {
          const img = state.slotImages[slot.key];
          const status = getSlotUploadStatus(slot.key);
          const isUploading = status === 'uploading';
          const isDone = status === 'done' && Boolean(img);
          const isError = status === 'error';
          const statusText = isUploading
            ? 'מעלה תמונה...'
            : (isDone ? '✓ התמונה עלתה' : (isError ? 'התמונה גדולה מדי או לא נשמרה. נסי שוב עם תמונה קלה יותר.' : ''));
          return `<div class="split-upload-slot ${isDone ? 'is-uploaded' : ''} ${isUploading ? 'is-uploading' : ''} ${isError ? 'is-error' : ''}">
            <div class="split-upload-slot-main">
              <span class="split-upload-slot-check" aria-hidden="true">${isDone ? '✓' : (isUploading ? '…' : '')}</span>
              <span style="font-weight:600;font-size:14px;color:#3b1f5c;flex:1">${escapeHtml(slot.label)}</span>
              ${statusText ? `<span class="split-upload-slot-status">${escapeHtml(statusText)}</span>` : ''}
            </div>
            ${img ? `<div class="split-upload-slot-preview"><img src="${escapeHtml(img)}" alt="${escapeHtml(slot.label)}" /></div>` : ''}
            <label class="split-btn ghost split-slot-upload-lbl" style="font-size:13px;padding:7px 14px;margin:0">
              ${img ? 'החלפה' : 'העלאה'}
              <input type="file" accept="image/*" data-slot-upload="${slot.key}" style="display:none" />
            </label>
            ${img ? `<button type="button" class="split-btn ghost" data-slot-clear="${slot.key}" style="font-size:13px;padding:7px 14px">הסרה</button>` : ''}
          </div>`;
        }).join('')}
      </div>
    </article>`;
}

function renderStep2() {
  if (productType === 'physical') {
    const mainPrompt = buildPhysicalPrompt('main');
    const usagePrompt = buildPhysicalPrompt('usage');
    return `${renderStep2Physical()}
      <article class="split-card">
        <h3>פרומפטים לתמונות</h3>
        <p style="margin:0;font-size:14px;color:#4b5563">העתיקי כל פרומפט והדביקי אותו בכלי AI ליצירת תמונות.</p>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <button type="button" class="split-btn ghost" data-copy-physical="main" style="font-size:14px">1. העתקת פרומפט — תמונה ראשית</button>
          <button type="button" class="split-btn ghost" data-copy-physical="usage" style="font-size:14px">2. העתקת פרומפט — תמונת שימוש</button>
          <button type="button" class="split-btn primary" data-copy-physical="all" style="font-size:14px">העתיקי את שניהם</button>
        </div>
      </article>
      ${renderSlotUploads()}`;
  }

  const flowCard = productType === 'website' ? `
    <article class="split-card">
      <h3>כרטיס תרשים זרימה</h3>
      <label class="${fieldClass('flowStart')}" data-error-key="flowStart"><span>מאיזה מסך מתחיל השימוש? <em>*</em></span><select data-flow="start"><option value="">בחרי</option>${[1, 2, 3].map((num) => `<option ${state.prototypeFlow.start === `מסך ${num}` ? 'selected' : ''}>מסך ${num}</option>`).join('')}</select>${renderError('flowStart')}</label>
      <label class="${fieldClass('flowEnd')}" data-error-key="flowEnd"><span>באיזה מסך מסתיים השימוש? <em>*</em></span><select data-flow="end"><option value="">בחרי</option>${[1, 2, 3].map((num) => `<option ${state.prototypeFlow.end === `מסך ${num}` ? 'selected' : ''}>מסך ${num}</option>`).join('')}</select>${renderError('flowEnd')}</label>
      <label class="${fieldClass('flowSummary')}" data-error-key="flowSummary"><span>תארי בקצרה את זרימת השימוש <em>*</em></span><textarea data-flow="summary" maxlength="260">${escapeHtml(state.prototypeFlow.summary)}</textarea>${renderCounter(state.prototypeFlow.summary, 260)}${renderError('flowSummary')}</label>
      <label class="${fieldClass('flowBranchToggle')}" data-error-key="flowBranchToggle"><span>האם יש הסתעפות? <em>*</em></span><select data-flow="hasBranch"><option value="">בחרי</option><option ${state.prototypeFlow.hasBranch === 'כן' ? 'selected' : ''}>כן</option><option ${state.prototypeFlow.hasBranch === 'לא' ? 'selected' : ''}>לא</option></select>${renderError('flowBranchToggle')}</label>
      ${state.prototypeFlow.hasBranch === 'כן' ? `<label class="${fieldClass('flowBranchText')}" data-error-key="flowBranchText"><span>אם כן: תארי את ההסתעפות <em>*</em></span><textarea data-flow="branch" maxlength="220">${escapeHtml(state.prototypeFlow.branch)}</textarea>${renderCounter(state.prototypeFlow.branch, 220)}${renderError('flowBranchText')}</label>` : ''}
    </article>
  ` : '';

  const helperIntro = `<article class="split-card"><p style="margin:0;font-size:15px;color:#4b5563;line-height:1.6">מלאו את שלושת המסכים המרכזיים שיופיעו בפוסטר.<br><small>בחרו מראש את שלושת המסכים שהכי מסבירים את המיזם: מסך פתיחה, מסך פעולה מרכזית ומסך תוצאה או ערך למשתמשת.</small></p></article>`;
  return `${helperIntro}${renderPrototypeScreens()}${flowCard}${renderSharedVisualSection()}`;
}

function renderStep3() {
  const buttons = state.images.map((_, index) =>
    `<button type="button" class="split-btn ghost" data-copy-image="${index}" style="font-size:14px">${index + 1}. העתקת פרומפט — מסך ${index + 1}</button>`
  ).join('');

  return `<article class="split-card">
    <h3>פרומפטים לתמונות</h3>
    <p style="margin:0;font-size:14px;color:#4b5563">העתיקי כל פרומפט והדביקי אותו בכלי AI ליצירת תמונות.</p>
    <div style="display:flex;gap:10px;flex-wrap:wrap">
      ${buttons}
      <button type="button" class="split-btn primary" data-copy-all-images style="font-size:14px">העתיקי את כולם</button>
    </div>
  </article>${renderSlotUploads()}`;
}

function renderStep4() {
  seedPosterBuilderState();
  const fontTiles = AVAILABLE_FONTS.map((font) => `
    <button type="button" class="split-font-tile ${state.design.titleFont === font.value ? 'active' : ''}" data-design="titleFont" data-value="${escapeHtml(font.value)}" title="${escapeHtml(font.label)}">
      <img src="${escapeHtml(font.img)}" alt="${escapeHtml(font.label)}" />
    </button>
  `).join('');
  const titleColorButtons = DESIGN_COLORS.map((color) => `
    <button type="button" class="split-tag split-color-tag ${state.design.titleColor === color ? 'active' : ''}" data-design="titleColor" data-value="${color}" title="${color}">
      <span class="split-color-dot" style="background:${color}"></span>
    </button>
  `).join('');
  const textColorButtons = DESIGN_COLORS.map((color) => `
    <button type="button" class="split-tag split-color-tag ${state.design.textColor === color ? 'active' : ''}" data-design="textColor" data-value="${color}" title="${color}">
      <span class="split-color-dot" style="background:${color}"></span>
    </button>
  `).join('');
  const titleColorPicker = `<label class="split-color-picker-wrap" title="בחירת צבע חופשי לכותרות"><span class="split-color-picker-dot"></span><input type="color" data-design="titleColor" value="${state.design.titleColor}" /></label>`;
  const textColorPicker  = `<label class="split-color-picker-wrap" title="בחירת צבע חופשי לטקסט"><span class="split-color-picker-dot"></span><input type="color" data-design="textColor"  value="${state.design.textColor}"  /></label>`;
  const bgTiles = `
    <button type="button" class="split-bg-tile ${!state.design.background ? 'active' : ''}" data-design="background" data-value="">
      <span class="split-bg-none">ללא רקע</span>
    </button>
    ${activeBackgrounds.map((bg) => `
      <button type="button" class="split-bg-tile ${state.design.background === bg.path ? 'active' : ''}" data-design="background" data-value="${escapeHtml(bg.path)}" title="${escapeHtml(bg.name)}">
        <img src="${escapeHtml(bg.path)}" alt="${escapeHtml(bg.name)}" />
        <span>${escapeHtml(bg.name)}</span>
      </button>
    `).join('')}`;

  const { titleFont, titleColor, textColor, background, shape, titleReadabilityEffect = 'none' } = state.design;
  const previewName = escapeHtml((state.research.projectName || 'שם המיזם').trim());
  const previewBg   = background ? `background-image:url('${background}');background-size:cover;background-position:center;` : 'background:linear-gradient(135deg,#f5f3ff,#ede9fe);';
  const previewBr   = shape === 0 ? '3px' : shape === 10 ? '7px' : '13px';
  const previewEffectClass = `title-effect-${titleReadabilityEffect}`;
  const titleEffectButtons = TITLE_READABILITY_EFFECT_OPTIONS.map((effect) => `
    <button type="button" class="split-tag split-title-effect-tag ${titleReadabilityEffect === effect.value ? 'active' : ''}" data-design="titleReadabilityEffect" data-value="${effect.value}">${effect.label}</button>
  `).join('');

  return `<article class="split-card">
    <h3>מיפוי ועיצוב לפוסטר</h3>
    <div class="split-design-wrap">
      <div class="split-design-layout">
        <div class="split-field"><span>רקע לפוסטר</span><div class="split-bg-grid">${bgTiles}</div></div>
        <div class="split-field"><span>פונט</span><div class="split-font-grid">${fontTiles}</div></div>
        <div class="split-field"><span>צבע כותרות</span><div class="split-tags">${titleColorButtons}${titleColorPicker}</div></div>
        <div class="split-field"><span>אפקט קריאות לכותרת</span><div class="split-tags">${titleEffectButtons}</div></div>
        <div class="split-field"><span>צבע טקסט</span><div class="split-tags">${textColorButtons}${textColorPicker}</div></div>
        <div class="split-field"><span>עיצוב תיבות</span><div class="split-tags">${SHAPE_OPTIONS.map((s) => `<button type="button" class="split-tag ${state.design.shape === s.value ? 'active' : ''}" data-design="shape" data-value="${s.value}">${s.label}</button>`).join('')}</div></div>
      </div>
      <div class="split-design-preview" style="${previewBg}">
        <div class="split-preview-inner">
          <div class="split-preview-title ${previewEffectClass}" style="font-family:'${titleFont}',sans-serif;color:${titleColor};">${previewName}</div>
          <div class="split-preview-line" style="background:linear-gradient(90deg,${titleColor},#d61f8c);"></div>
          <div class="split-preview-cards">
            <div class="split-preview-card" style="border-radius:${previewBr};border-color:${titleColor}33;">
              <div class="split-preview-cap" style="color:${titleColor};">הבעיה שזיהינו</div>
              <div class="split-preview-body" style="color:${textColor};font-family:'${titleFont}',sans-serif;">תיאור הבעיה שזיהינו</div>
            </div>
            <div class="split-preview-card" style="border-radius:${previewBr};border-color:${titleColor}33;">
              <div class="split-preview-cap" style="color:${titleColor};">תובנות מהחקר</div>
              <div class="split-preview-body" style="color:${textColor};font-family:'${titleFont}',sans-serif;">ממצאי המחקר שלנו</div>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div class="split-final-actions">
      <a class="split-btn primary" href="./editor.html?type=${requestedProductType}${schoolSlug !== 'default' ? `&school=${encodeURIComponent(schoolSlug)}` : ''}">יצירת הפוסטר</a>
      <button type="button" class="split-btn submit" data-submit-poster ${state.submitStatus === 'sending' ? 'disabled' : ''}>${state.submitStatus === 'sending' ? 'שולחות...' : 'שליחת פוסטר'}</button>
    </div>
    ${state.submitMessage ? `<p class="split-submit-message ${state.submitStatus}">${escapeHtml(state.submitMessage)}</p>` : ''}
  </article>`;
}

function renderBody() {
  if (state.step === 1) return renderStep1();
  if (state.step === 2) return renderStep2();
  if (state.step === MAX_STEP) return renderStep4();
  return renderStep3();
}

function renderStepper() {
  return `<div class="split-stepper">${STEP_LABELS.map((label, index) => {
    const stepNo = index + 1;
    const cls = stepNo < state.step ? 'completed' : (stepNo === state.step ? 'active' : '');
    return `<button type="button" class="split-step ${cls}" data-step="${stepNo}">${stepNo}. ${label}</button>`;
  }).join('')}</div>`;
}


function renderMissingDataWarningModal() {
  return `<div class="split-warning-overlay" role="dialog" aria-modal="true" aria-labelledby="split-warning-title">
    <div class="split-warning-modal">
      <h2 id="split-warning-title">חסרים נתונים להמשך</h2>
      <p>לא כל הפרטים מולאו. אפשר להמשיך, אבל חשוב לדעת שהפרומפט או הפוסטר שייבנו עלולים להיות פחות מדויקים.</p>
      <p>מומלץ להשלים את הפרטים לפני ההמשך.</p>
      <div class="split-warning-actions">
        <button type="button" class="split-btn ghost" data-warning-action="back">לחזור ולהשלים</button>
        <button type="button" class="split-btn primary" data-warning-action="continue">להמשיך בכל זאת</button>
      </div>
    </div>
  </div>`;
}

function render() {
  if (inResearch) {
    const url = new URL(location.href);
    url.searchParams.set('stage', workspaceStage());
    history.replaceState(history.state, '', url);
    research.showStage(workspaceStage(), stage => {
      state.step = stage === 'research' ? 1 : stage === 'prompt' ? 2 : MAX_STEP;
      state.visibleErrors = [];
      state.pendingWarningStep = null;
      state.navErrorMessage = '';
      render();
      window.scrollTo(0, 0);
    });
  }
  normalizeAppImageMapping();
  sanitizeOtherFields();
  root.innerHTML = `
  <style>
    html,body,#root{height:auto;min-height:100%}
    body{overflow-y:auto;overflow-x:hidden;background:radial-gradient(circle at top,#f8f3ff 0%,#f6f8fc 45%,#f2f5fb 100%)}
    .split-shell{max-width:980px;margin:0 auto;padding:30px 18px 42px;font-family:'IBM Plex Sans Hebrew','Rubik',sans-serif;color:#1f2937;direction:rtl}
    .split-school-intro{display:flex;align-items:center;justify-content:center;gap:12px;margin:0 auto 12px;padding:12px 16px;width:fit-content;max-width:100%;border-radius:16px;background:#fff;border:1px solid #e2d4fb;box-shadow:0 4px 18px rgba(94,39,80,.09)}
    .split-school-intro img{width:54px;height:54px;object-fit:contain;border-radius:10px;background:#fff}
    .split-school-intro span{display:block;font-size:12px;color:#7c3aed;font-weight:700}
    .split-school-intro strong{display:block;font-size:18px;color:#4c1d95}
    .split-header{margin-bottom:14px;text-align:center;padding:18px 22px;border-radius:20px;background:linear-gradient(155deg,#fff 0%,#f6f0ff 100%);border:1px solid rgba(196,181,253,.5);box-shadow:0 8px 32px rgba(94,39,80,.12),0 2px 6px rgba(94,39,80,.06)}
    .split-title{margin:0;font-size:1.7rem;color:#5E2750}
    .split-sub{margin:8px 0 0;color:#59657a}
    .split-stepper{display:grid;grid-template-columns:repeat(${MAX_STEP},minmax(0,1fr));gap:9px;margin:20px 0}
    .split-step{border:1.5px solid #d8b4d8;background:linear-gradient(180deg,#fff,#fdfaff);border-radius:999px;padding:10px 6px;cursor:pointer;font:inherit;font-weight:500;color:#5E2750;box-shadow:0 2px 8px rgba(94,39,80,.08);transition:.2s ease}
    .split-step:hover{transform:translateY(-2px);box-shadow:0 6px 16px rgba(94,39,80,.18);border-color:#b07ad0}
    .split-step.active{background:linear-gradient(135deg,#5E2750,#7c3aed);color:#fff;border-color:transparent;box-shadow:0 6px 18px rgba(94,39,80,.34)}
    .split-step.completed{background:linear-gradient(135deg,#f3e8ff,#ede9fe);border-color:#c084fc;color:#6d28d9}
    .split-body{display:grid;gap:16px;padding:2px}
    .split-card{background:linear-gradient(160deg,#ffffff 0%,#faf8ff 100%);border:1px solid #e2d4fb;border-radius:18px;padding:18px 20px;display:grid;gap:13px;box-shadow:0 6px 24px rgba(94,39,80,.09),0 2px 6px rgba(15,23,42,.05);position:relative;overflow:hidden}
    .split-card::before{content:'';position:absolute;top:0;right:0;left:0;height:3px;background:linear-gradient(90deg,#7c3aed,#5E2750,#b45ead);border-radius:18px 18px 0 0}
    .split-card h3{margin:0;color:#4c1d95;font-size:1rem;font-weight:700;padding-top:2px}
    .split-field{display:grid;gap:8px}
    .split-field>span,.split-field label>span{font-weight:600;font-size:14.5px;color:#3b1f5c}
    .split-field span em{color:#b91c1c;font-style:normal}
    .split-field textarea,.split-field input,.split-field select{border:1.5px solid #d5c5f0;border-radius:12px;padding:10px 12px;font:inherit;direction:rtl;background:linear-gradient(180deg,#fff,#fdfcff);transition:border-color .18s ease,box-shadow .18s ease;box-shadow:0 1px 4px rgba(94,39,80,.06)}
    .split-field input,.split-field textarea{width:min(640px,100%)}
    .split-field select{width:min(430px,100%);min-width:220px}
    .split-field-compact{justify-items:start}
    .split-field textarea:focus,.split-field input:focus,.split-field select:focus{outline:none;border-color:#8b5cf6;box-shadow:0 0 0 3px rgba(139,92,246,.16),0 2px 8px rgba(94,39,80,.08)}
    .split-field.error textarea,.split-field.error input,.split-field.error select,.split-card.error{border-color:#dc2626;box-shadow:0 0 0 2px rgba(220,38,38,.08)}
    .split-field textarea{min-height:43px;line-height:1.5;font-size:15px}
    .split-field.short-field textarea{height:44px;min-height:44px;resize:none;overflow:hidden}
    .split-field.medium-field textarea{min-height:68px}
    .split-field.long-field textarea{min-height:96px}
    .split-counter{font-size:12px;color:#2f855a;line-height:1.2}
    .split-counter.near-limit{color:#b7791f}
    .split-counter.full,.split-counter.overflow{color:#c53030}
    .split-field :is(textarea,input).char-state-near-limit{border-color:#d97706;box-shadow:0 0 0 2px rgba(217,119,6,.08)}
    .split-field :is(textarea,input).char-state-full,.split-field :is(textarea,input).char-state-overflow{border-color:#dc2626;box-shadow:0 0 0 2px rgba(220,38,38,.1)}
    .split-error{color:#b91c1c;font-weight:600}
    .split-tags{display:flex;gap:8px;flex-wrap:wrap}
    .split-tag{border:1.5px solid #d5c5f0;border-radius:999px;padding:8px 14px;background:linear-gradient(180deg,#fff,#faf7ff);cursor:pointer;transition:.18s ease;color:#4c1d95;font-size:14px;box-shadow:0 1px 4px rgba(94,39,80,.07)}
    .split-tag:hover{border-color:#9d6be0;background:linear-gradient(180deg,#f5f0ff,#ede9fe);transform:translateY(-1px);box-shadow:0 4px 12px rgba(94,39,80,.15)}
    .split-tag.active{background:linear-gradient(135deg,#5E2750,#7c3aed);color:#fff;border-color:transparent;box-shadow:0 5px 14px rgba(94,39,80,.3);transform:translateY(-1px)}
    .split-color-tag{display:flex;align-items:center;gap:0;padding:5px}
    .split-color-dot{width:22px;height:22px;border-radius:50%;border:2px solid rgba(0,0,0,.16)}
    .split-bg-grid{display:grid;grid-template-columns:repeat(6,auto);gap:8px;justify-content:start}
    .split-bg-tile{border:2px solid #ddd0f5;border-radius:12px;padding:3px;cursor:pointer;background:linear-gradient(180deg,#fff,#fdfcff);transition:.18s ease;display:flex;flex-direction:column;align-items:center;box-shadow:0 1px 4px rgba(94,39,80,.06)}
    .split-bg-tile:hover{border-color:#8b5cf6;transform:translateY(-2px);box-shadow:0 6px 16px rgba(94,39,80,.18)}
    .split-bg-tile.active{border-color:#5E2750;box-shadow:0 0 0 2px rgba(94,39,80,.28),0 4px 12px rgba(94,39,80,.14)}
    .split-bg-tile img{width:64px;height:82px;object-fit:cover;border-radius:8px;display:block}
    .split-bg-tile span{font-size:10px;color:#4c1d95;margin-top:3px;line-height:1}
    .split-bg-none{width:64px;height:82px;display:flex;align-items:center;justify-content:center;background:#f3f4f6;border-radius:8px;color:#6b7280;font-size:11px;text-align:center}
    .split-font-grid{display:grid;grid-template-columns:repeat(3,auto);gap:8px;justify-content:start}
    .split-font-tile{border:2px solid #ddd0f5;border-radius:12px;padding:6px 10px;cursor:pointer;background:linear-gradient(180deg,#fff,#fdfcff);transition:.18s ease;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 4px rgba(94,39,80,.06)}
    .split-font-tile:hover{border-color:#8b5cf6;transform:translateY(-2px);box-shadow:0 6px 16px rgba(94,39,80,.18)}
    .split-font-tile.active{border-color:#5E2750;box-shadow:0 0 0 2px rgba(94,39,80,.28),0 4px 12px rgba(94,39,80,.12)}
    .split-font-tile img{height:34px;max-width:130px;object-fit:contain;display:block}
    .split-color-picker-wrap{position:relative;width:36px;height:36px;border-radius:50%;border:2px solid #ddd0f5;cursor:pointer;flex-shrink:0;overflow:hidden;box-shadow:0 1px 4px rgba(94,39,80,.1);transition:border-color .18s,box-shadow .18s;display:inline-block}
    .split-color-picker-wrap:hover{border-color:#8b5cf6;box-shadow:0 0 0 3px rgba(139,92,246,.18)}
    .split-color-picker-dot{display:block;width:100%;height:100%;border-radius:50%;background:conic-gradient(red,#ff0,lime,cyan,blue,magenta,red);pointer-events:none}
    .split-color-picker-wrap input[type=color]{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer;border:none;padding:0}
    .split-title-effect-tag{font-size:12px;padding:8px 12px;min-height:32px}
    .split-title-effect-tag.active{box-shadow:0 0 0 2px rgba(94,39,80,.2)}
    @media(max-width:600px){.split-bg-grid{grid-template-columns:repeat(3,auto)}.split-font-grid{grid-template-columns:repeat(2,auto)}}
    .split-design-wrap{display:grid;grid-template-columns:1fr auto;gap:16px;align-items:start}
    @media(max-width:700px){.split-design-wrap{grid-template-columns:1fr}}
    .split-design-layout{display:grid;gap:12px;padding:14px;border-radius:16px;background:linear-gradient(155deg,rgba(248,245,255,.9),rgba(237,233,254,.6));border:1px solid #ddd0f5;box-shadow:0 2px 10px rgba(94,39,80,.06)}
    .split-design-preview{width:200px;border-radius:16px;overflow:hidden;box-shadow:0 8px 32px rgba(94,39,80,.22);flex-shrink:0;position:sticky;top:80px}
    @media(max-width:700px){.split-design-preview{width:100%;position:static}}
    .split-preview-inner{padding:12px 10px 0;background:rgba(255,255,255,.12);backdrop-filter:blur(4px);display:flex;flex-direction:column;gap:8px}
    .split-preview-title{font-size:14px;font-weight:900;text-align:center;line-height:1.2;padding:0 4px;word-break:break-word}
    .split-preview-title.title-effect-halo,.split-preview-title.title-effect-halo-outline{text-shadow:0 0 4px rgba(255,255,255,.96),0 0 10px rgba(255,255,255,.88),0 0 18px rgba(255,248,232,.72)}
    .split-preview-title.title-effect-outline,.split-preview-title.title-effect-halo-outline{-webkit-text-stroke:.55px rgba(255,255,255,.92);paint-order:stroke fill}
    .split-preview-line{height:2px;border-radius:2px;margin:0 auto;width:60px}
    .split-preview-cards{display:grid;grid-template-columns:1fr 1fr;gap:5px}
    .split-preview-card{background:rgba(255,255,255,.82);border:1px solid #ddd0f5;padding:6px 7px;display:flex;flex-direction:column;gap:3px}
    .split-preview-cap{font-size:6.5px;font-weight:800;text-transform:uppercase;letter-spacing:.6px}
    .split-preview-body{font-size:7.5px;line-height:1.4;color:#444}
    .split-preview-footer{padding:6px 10px;font-size:7px;font-weight:700;letter-spacing:.8px;color:rgba(255,255,255,.85);text-align:center;margin-top:8px}
    .split-nav{display:flex;justify-content:space-between;gap:10px;margin-top:18px}
    .split-btn{border:none;border-radius:12px;padding:11px 24px;cursor:pointer;font:inherit;font-weight:600;box-shadow:0 4px 14px rgba(15,23,42,.12);transition:.18s ease;width:fit-content;text-decoration:none;display:inline-flex;align-items:center;gap:6px}
    .split-btn:hover{transform:translateY(-2px);box-shadow:0 8px 22px rgba(15,23,42,.16)}
    .split-btn.primary{background:linear-gradient(135deg,#5E2750,#7c3aed);color:#fff;box-shadow:0 6px 18px rgba(94,39,80,.3)}
    .split-btn.primary:hover{box-shadow:0 10px 26px rgba(94,39,80,.4)}
    .split-btn.ghost{background:linear-gradient(135deg,#ede9fe,#f3e8ff);color:#5E2750;border:1.5px solid #d5c5f0}
    .split-btn.submit{background:linear-gradient(135deg,#1a5c3a,#22c55e);color:#fff;box-shadow:0 6px 18px rgba(26,92,58,.26)}
    .split-final-actions{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
    .split-submit-message{margin:0;padding:10px 12px;border-radius:10px;font-size:14px;font-weight:700;width:fit-content}
    .split-submit-message.success{background:#ecfdf5;color:#166534;border:1px solid #bbf7d0}
    .split-submit-message.error{background:#fff1f2;color:#b91c1c;border:1px solid #fecdd3}
    .split-btn:disabled{opacity:.5;cursor:not-allowed}
    .split-nav .split-btn{width:auto}
    .split-alert{background:linear-gradient(135deg,#fee2e2,#fef3c7);color:#991b1b;border:1px solid #fecaca;border-radius:12px;padding:10px 14px;box-shadow:0 2px 8px rgba(220,38,38,.1)}
    .split-warning-overlay{position:fixed;inset:0;z-index:1000;background:rgba(28,18,42,.48);display:flex;align-items:center;justify-content:center;padding:20px}
    .split-warning-modal{width:min(460px,100%);background:#fff;border-radius:22px;padding:26px;box-shadow:0 24px 80px rgba(35,20,55,.32);border:1px solid rgba(94,39,80,.12);text-align:right;direction:rtl}
    .split-warning-modal h2{margin:0 0 12px;color:#5E2750;font-size:24px;font-weight:900}
    .split-warning-modal p{margin:0 0 10px;color:#374151;line-height:1.7;font-size:15px}
    .split-warning-actions{display:flex;gap:12px;justify-content:flex-start;flex-wrap:wrap;margin-top:22px}
    .split-prompt{white-space:pre-wrap;direction:ltr;text-align:left;background:linear-gradient(155deg,#f8fafc,#f0eeff);border:1.5px dashed #b9a5f8;border-radius:14px;padding:14px;line-height:1.62;box-shadow:inset 0 2px 6px rgba(94,39,80,.06),0 2px 8px rgba(94,39,80,.05);font-size:13.5px}
    .split-link{display:inline-block;background:linear-gradient(135deg,#5E2750,#7c3aed);color:#fff;text-decoration:none;border-radius:12px;padding:11px 16px;box-shadow:0 8px 18px rgba(94,39,80,.28)}
    .split-picks{display:flex;gap:8px;flex-wrap:wrap}
    .split-check{display:flex;gap:6px;align-items:center}
    .split-slot-grid{display:grid;gap:16px}
    .split-slot-grid-2{grid-template-columns:repeat(2,1fr)}
    .split-slot-grid-3{grid-template-columns:repeat(3,1fr)}
    .split-slot-item{display:flex;flex-direction:column;align-items:center;gap:10px}
    .split-slot-preview{width:100%;aspect-ratio:${requestedProductType === 'app' ? '9/16' : requestedProductType === 'physical' ? '1/1' : '16/9'};border:2px dashed #b9a5f8;border-radius:14px;display:flex;align-items:center;justify-content:center;background:linear-gradient(155deg,#f8f5ff,#ede9fe);overflow:hidden;transition:border-color .18s}
    .split-slot-preview.has-image{border-style:solid;border-color:#7c3aed;background:#000}
    .split-slot-preview img{width:100%;height:100%;object-fit:cover;border-radius:12px;display:block}
    .split-slot-placeholder{font-size:13px;color:#7c3aed;text-align:center;padding:12px;line-height:1.5}
    .split-slot-label{font-size:13px;font-weight:700;color:#4c1d95;text-align:center}
    .split-slot-upload-lbl{cursor:pointer;font-size:13px;padding:8px 14px}
    .split-upload-error{margin:0;padding:10px 12px;border-radius:10px;background:#fff1f2;color:#b91c1c;border:1px solid #fecdd3;font-size:13px;font-weight:600}
    .split-compact-btn{font-size:12px;padding:6px 10px;line-height:1.2;opacity:.88}
    .split-upload-slot{display:flex;align-items:center;gap:12px;padding:10px 14px;border-radius:12px;background:#faf8ff;border:1px solid #e2d4fb}
    .split-upload-slot.is-uploaded{background:#f0fdf4;border-color:#86efac}
    .split-upload-slot.is-uploading{background:#eff6ff;border-color:#93c5fd}
    .split-upload-slot.is-error{background:#fff1f2;border-color:#fecdd3}
    .split-upload-slot-main{display:flex;align-items:center;gap:10px;min-width:0;flex:1}
    .split-upload-slot-check{width:24px;height:24px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:#e5e7eb;color:#fff;font-size:15px;font-weight:800;flex:0 0 auto}
    .split-upload-slot.is-uploaded .split-upload-slot-check{background:#16a34a}
    .split-upload-slot-status{font-size:12px;font-weight:700;color:#166534}
    .split-upload-slot-preview{width:44px;height:44px;border-radius:8px;overflow:hidden;border:1px solid #bbf7d0;flex:0 0 auto;background:#dcfce7}
    .split-upload-slot-preview img{width:100%;height:100%;object-fit:cover;display:block}
    @media (max-width:900px){.split-shell{max-width:780px}}
    @media (max-width:800px){.split-stepper{grid-template-columns:1fr 1fr}.split-shell{padding:20px 12px 34px}.split-field select,.split-field input,.split-field textarea{width:100%;min-width:0}.split-slot-grid-3{grid-template-columns:repeat(2,1fr)}}
  </style>
  <main class="split-shell">
    <header class="split-header">
      <h1 class="split-title">בונות פוסטר חקר — ${PRODUCT_TITLE[requestedProductType] || PRODUCT_TITLE.website}</h1>
      <p class="split-sub">כל הזרימה מותאמת לשלב החקר, הפרומפט והתמונות, עם מיפוי לפוסטר הקיים.</p>
    </header>
    ${!schoolKnown ? `<div class="split-alert">קוד בית הספר "<strong>${escapeHtml(requestedSchoolSlug)}</strong>" לא נמצא. נטענת תצורת ברירת המחדל.</div>` : ''}
    ${renderSchoolIntro()}
    ${inResearch ? '' : renderStepper()}
    ${state.visibleErrors.length ? '<div class="split-alert">יש להשלים את השדות החסרים לפני מעבר לשלב הבא.</div>' : ''}
    <section class="split-body">${renderBody()}</section>
    ${state.navErrorMessage ? `<p class="split-upload-error" style="margin-top:10px">${escapeHtml(state.navErrorMessage)}</p>` : ''}
    <nav class="split-nav">
      <button type="button" class="split-btn ghost" data-nav="back" ${state.step === 1 ? 'disabled' : ''}>חזרה</button>
      <button type="button" class="split-btn primary" data-nav="next">${state.step === MAX_STEP ? 'סיום' : 'המשיכי לשלב הבא'}</button>
    </nav>
  </main>
  ${state.pendingWarningStep ? renderMissingDataWarningModal() : ''}`;
  wireEvents();
}


function renderSchoolIntro() {
  if (!schoolConfig.name && !schoolConfig.logo) return '';
  return `<section class="split-school-intro">
    ${schoolConfig.logo ? `<img src="${escapeHtml(schoolConfig.logo)}" alt="${escapeHtml(schoolConfig.name || 'לוגו בית הספר')}" />` : ''}
    <div>
      <span>בית ספר</span>
      <strong>${escapeHtml(schoolConfig.name || 'פורצות דרך')}</strong>
    </div>
  </section>`;
}

function toggleArray(target, value, max) {
  const idx = target.indexOf(value);
  if (idx >= 0) target.splice(idx, 1);
  else if (target.length < max) target.push(value);
}

function applyTag(tag, value, max) {
  if (tag.startsWith('components-')) {
    const i = Number(tag.replace('components-', ''));
    toggleArray(state.prototypeScreens[i].components, value, max);
    return;
  }
  if (tag.startsWith('emphasis-')) {
    const i = Number(tag.replace('emphasis-', ''));
    toggleArray(state.prototypeScreens[i].emphasis, value, max);
    return;
  }
  if (tag === 'shared-style') return toggleArray(state.sharedVisualPrompt.style, value, max);
  if (tag === 'shared-avoid') return toggleArray(state.sharedVisualPrompt.avoid, value, max);
  if (tag === 'main-highlight') return toggleArray(state.physicalPrompt.main.highlight, value, max);
  if (tag === 'usage-props') return toggleArray(state.physicalPrompt.usage.props, value, max);
  if (tag === 'usage-highlight') return toggleArray(state.physicalPrompt.usage.highlight, value, max);
}

async function copyText(text, button) {
  await navigator.clipboard.writeText(text);
  const original = button.textContent;
  button.textContent = 'הועתק';
  setTimeout(() => { button.textContent = original; }, 1200);
}

function wireEvents() {
  const OTHER_TRIGGER_KEYS = new Set([
    'appearance', 'highlight', 'material', 'background', 'style', 'realism', 'avoid',
    'user', 'peopleCount', 'location', 'props',
    'type', 'components', 'emphasis'
  ]);

  root.querySelectorAll('[data-step]').forEach((button) => {
    button.addEventListener('click', () => {
      const target = Number(button.dataset.step);
      if (target < state.step) {
        state.errors = {};
        state.visibleErrors = [];
        state.step = target;
        render();
      }
    });
  });

  root.querySelectorAll('[data-research]').forEach((input) => {
    input.addEventListener('input', () => {
      state.research[input.dataset.research] = input.value;
      state.errors[input.dataset.research] = '';
      state.visibleErrors = state.visibleErrors.filter((key) => key !== input.dataset.research);
      updateCounterForInput(input);
      persistSplitFlowState();
    });
  });

  root.querySelectorAll('[data-physical]').forEach((input) => {
    input.addEventListener('input', () => {
      const block = input.dataset.physical;
      const key = input.dataset.key;
      state.physicalPrompt[block][key] = input.value;
      state.visibleErrors = state.visibleErrors.filter((err) => !err.toLowerCase().includes(key.toLowerCase()));
      persistSplitFlowState();
      if (OTHER_TRIGGER_KEYS.has(key)) return render();
      updateCounterForInput(input);
    });
  });

  root.querySelectorAll('[data-screen]').forEach((input) => {
    input.addEventListener('input', () => {
      const screen = state.prototypeScreens[Number(input.dataset.screen)];
      screen[input.dataset.key] = input.value;
      state.visibleErrors = [];
      persistSplitFlowState();
      if (OTHER_TRIGGER_KEYS.has(input.dataset.key)) return render();
      updateCounterForInput(input);
    });
  });

  root.querySelectorAll('[data-shared]').forEach((input) => {
    input.addEventListener('input', () => {
      const key = input.dataset.shared;
      state.sharedVisualPrompt[key] = input.value;
      state.visibleErrors = state.visibleErrors.filter((err) => !err.startsWith('shared'));
      persistSplitFlowState();
      if (OTHER_TRIGGER_KEYS.has(key)) return render();
      updateCounterForInput(input);
    });
  });

  root.querySelectorAll('[data-flow]').forEach((input) => {
    input.addEventListener('input', () => {
      state.prototypeFlow[input.dataset.flow] = input.value;
      state.visibleErrors = state.visibleErrors.filter((key) => !key.startsWith('flow'));
      updateCounterForInput(input);
      persistSplitFlowState();
      if (input.dataset.flow === 'hasBranch') render();
    });
  });

  root.querySelectorAll('[data-tag]').forEach((button) => {
    button.addEventListener('click', () => {
      applyTag(button.dataset.tag, button.dataset.value, Number(button.dataset.max));
      state.visibleErrors = [];
      persistSplitFlowState();
      render();
    });
  });

  root.querySelectorAll('[data-design]').forEach((input) => {
    const eventName = (input.tagName === 'SELECT' || (input.tagName === 'INPUT' && input.type === 'color')) ? 'change' : 'click';
    input.addEventListener(eventName, () => {
      const key = input.dataset.design;
      const value = input.dataset.value ?? input.value;
      state.design[key] = key === 'shape' ? Number(value) : value;
      persistSplitFlowState();
      seedPosterBuilderState();
      render();
    });
  });

  root.querySelectorAll('[data-copy-image]').forEach((button) => {
    button.addEventListener('click', () => {
      copyText(buildDigitalPrompt(Number(button.dataset.copyImage)), button);
    });
  });

  const copyAllImages = root.querySelector('[data-copy-all-images]');
  if (copyAllImages) {
    copyAllImages.addEventListener('click', () => {
      const text = state.images.map((_, idx) => `פרומפט ${idx + 1}:\n${buildDigitalPrompt(idx)}`).join('\n\n');
      copyText(text, copyAllImages);
    });
  }

  root.querySelectorAll('[data-copy-physical]').forEach((button) => {
    button.addEventListener('click', () => {
      const mode = button.dataset.copyPhysical;
      if (mode === 'main') return copyText(buildPhysicalPrompt('main'), button);
      if (mode === 'usage') return copyText(buildPhysicalPrompt('usage'), button);
      return copyText(`פרומפט תמונה ראשית:\n${buildPhysicalPrompt('main')}\n\nפרומפט תמונת שימוש:\n${buildPhysicalPrompt('usage')}`, button);
    });
  });
  const clearLocalWorkBtn = root.querySelector('[data-clear-local-work]');
  if (clearLocalWorkBtn) {
    clearLocalWorkBtn.addEventListener('click', () => resetLocalWorkAndReload());
  }

  root.querySelectorAll('[data-slot-upload]').forEach((input) => {
    input.addEventListener('change', async () => {
      const slotKey = input.dataset.slotUpload;
      const file = input.files?.[0];
      if (!file || !slotKey) return;

      if (!file.type.startsWith('image/')) {
        state.slotUploadStatus[slotKey] = 'error';
        state.navErrorMessage = 'אפשר להעלות רק קבצי תמונה.';
        render();
        input.value = '';
        return;
      }

      state.slotUploadStatus[slotKey] = 'uploading';
      state.navErrorMessage = '';
      render();

      try {
        const compressedDataUrl = await compressImageFile(file);
        state.slotImages[slotKey] = compressedDataUrl;
        state.slotUploadStatus[slotKey] = 'done';
        state.errors.slotUploads = '';
        state.visibleErrors = state.visibleErrors.filter((key) => key !== 'slotUploads');

        try {
          persistSplitFlowState();
        } catch (err) {
          state.slotImages[slotKey] = null;
          state.slotUploadStatus[slotKey] = 'error';
          state.navErrorMessage = 'התמונה גדולה מדי או לא נשמרה. נסי שוב עם תמונה קלה יותר.';
          render();
          input.value = '';
          return;
        }

        render();
      } catch (err) {
        state.slotUploadStatus[slotKey] = 'error';
        state.navErrorMessage = 'התמונה לא עלתה. נסי תמונה אחרת.';
        render();
      } finally {
        input.value = '';
      }
    });
  });

  root.querySelectorAll('[data-slot-clear]').forEach((button) => {
    button.addEventListener('click', () => {
      state.slotImages[button.dataset.slotClear] = null;
      state.slotUploadStatus[button.dataset.slotClear] = 'empty';
      state.navErrorMessage = '';
      state.pendingWarningStep = null;
      persistSplitFlowState();
      render();
    });
  });

  const submitButton = root.querySelector('[data-submit-poster]');
  if (submitButton) {
    submitButton.addEventListener('click', () => {
      submitPoster();
    });
  }

  initializeCounters();

  root.querySelector('[data-nav="back"]').addEventListener('click', () => {
    if (state.step > 1) {
      state.step = Math.max(1, state.step - 1);
      state.errors = {};
      state.visibleErrors = [];
      state.navErrorMessage = '';
      state.pendingWarningStep = null;
      persistSplitFlowState();
      render();
    }
  });

  root.querySelector('[data-nav="next"]').addEventListener('click', () => {
    if (state.step >= MAX_STEP) return;

    if (state.step === 1) {
      const errors = validateStep(state.step);
      if (Object.keys(errors).length) {
        state.navErrorMessage = '';
        state.pendingWarningStep = null;
        focusFirstInvalidField(state.step, errors);
        return;
      }
      moveToNextStep();
      return;
    }

    const { blocking, warning } = getWarningErrorsForStep(state.step);
    if (Object.keys(blocking).length) {
      state.visibleErrors = Object.keys(blocking);
      state.navErrorMessage = blocking.slotUploads || '';
      state.pendingWarningStep = null;
      render();
      const uploadsCard = root.querySelector('.split-upload-error');
      uploadsCard?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (Object.keys(warning).length) {
      state.visibleErrors = [];
      state.navErrorMessage = '';
      state.pendingWarningStep = state.step;
      render();
      return;
    }
    moveToNextStep();
  });

  root.querySelectorAll('[data-warning-action]').forEach((button) => {
    button.addEventListener('click', () => {
      if (button.dataset.warningAction === 'continue') {
        moveToNextStep();
        return;
      }
      state.pendingWarningStep = null;
      render();
    });
  });
}

resetActivePosterState();
initializeFreshStartIfRequested();
const resolvedSubmission = inResearch ? { mode:'none' } : await resolveExistingSubmission();
let hydratedFromSubmission = false;
if (resolvedSubmission.mode === 'single') {
  clearLocalPosterContextKeys();
  const scopedContextKey = getScopedContextStorageKey();
  if (scopedContextKey) localStorage.setItem(scopedContextKey, Date.now().toString());
  hydrateStateFromSubmission(resolvedSubmission.submission);
  hydratedFromSubmission = true;
} else if (resolvedSubmission.mode === 'multi' || resolvedSubmission.mode === 'conflict' || resolvedSubmission.mode === 'error' || resolvedSubmission.mode === 'not_found' || resolvedSubmission.mode === 'invalid') {
  state.submitStatus = 'error';
  state.submitMessage = resolvedSubmission.message;
}
initializeFreshStartIfRequested();
if (!hydratedFromSubmission && (!hasScopedPosterContext || resolvedSubmission.mode === 'none')) {
  hydrateStateFromStorage();
}
if (!hydratedFromSubmission && resolvedSubmission.mode === 'new_group') {
  console.info('[split-flow] started new for group with no submissions:', requestedGroupCode);
}
if (!hydratedFromSubmission && requestedPosterId) {
  state.submitStatus = 'error';
  state.submitMessage = state.submitMessage || `לא ניתן לטעון את הפוסטר poster_id=${requestedPosterId}.`;
}
if (inResearch) {
  prefillResearchAnswers(state.research, research.state);
  const stage = pageParams.get('stage');
  if (stage === 'research') state.step = 1;
  if (stage === 'prompt' && workspaceStage() !== 'prompt') state.step = 2;
  if (stage === 'poster') state.step = MAX_STEP;
}
const resetMsg = inResearch ? '' : pageParams.get('local_reset_msg');
if (resetMsg) {
  state.submitStatus = 'success';
  state.submitMessage = resetMsg;
  const cleanUrl = new URL(window.location.href);
  cleanUrl.searchParams.delete('local_reset_msg');
  history.replaceState({}, '', `${cleanUrl.pathname}${cleanUrl.search}${cleanUrl.hash}`);
}
render();
