// Central configuration for the Portzot Derech group research space.
// Stage and question ids stay stable if display order changes. Answers are stored
// under those ids, so adding a stage or reordering stages does not drop saved work.
// Six existing specification stages, a team decision, and a non-interactive future prompt card.

export const RESEARCH_SPACE = {
  program: 'portzot-derech',
  title: {
    he: 'מרחב החקר | פורצות דרך',
    ar: 'مساحة البحث | رائدات الطريق',
  },
  stages: [
    {
      id: 'idea',
      title: { he: 'הרעיון שלנו', ar: 'فكرتنا' },
      questions: ['product_name', 'problem', 'audience', 'audience_choices', 'audience_detail', 'solution'],
      required: ['product_name', 'problem', 'audience', 'solution'],
    },
    {
      id: 'product-type',
      title: { he: 'סוג המוצר', ar: 'نوع المنتج' },
      questions: ['product_type', 'type_reason', 'type_reason_choices', 'type_reason_detail'],
      required: ['product_type'],
    },
    {
      id: 'features',
      title: { he: 'יכולות המוצר', ar: 'خصائص المنتج' },
      questions: ['essential_1', 'essential_1_choices', 'essential_1_detail', 'essential_2', 'essential_2_choices', 'essential_2_detail', 'essential_3', 'essential_3_choices', 'essential_3_detail', 'future_feature'],
      required: ['essential_1', 'essential_2', 'essential_3'],
    },
    {
      id: 'user-flow',
      title: { he: 'מסלול שימוש', ar: 'مسار الاستخدام' },
      questions: ['flow_1', 'flow_2', 'flow_3', 'flow_4', 'flow_5', 'flow_6', 'friction_type', 'friction_type_choices', 'friction_type_other', 'friction_detail', 'friction_detail_choices', 'friction_detail_detail', 'friction_fix', 'friction_fix_choices', 'friction_fix_detail'],
      required: ['flow_1', 'flow_2', 'flow_3', 'flow_4', 'friction_fix'],
    },
    {
      id: 'technology',
      title: { he: 'טכנולוגיה', ar: 'التقنية' },
      questions: ['input_data', 'input_data_choices', 'input_data_detail', 'processing', 'processing_choices', 'processing_detail', 'output_data', 'output_data_choices', 'output_data_detail', 'tech_sensor', 'tech_camera', 'tech_gps', 'tech_app', 'tech_connect', 'tech_ai', 'tech_components', 'tech_unsure', 'tech_other', 'tech_to_check', 'tech_to_check_choices', 'tech_to_check_detail'],
      required: ['input_data', 'processing', 'output_data'],
    },
    {
      id: 'review',
      title: { he: 'בודקות ושומרות', ar: 'نراجع ونحفظ' },
      questions: ['unique_value', 'unique_value_choices', 'unique_value_detail', 'check_problem', 'check_features', 'check_flow', 'check_tech', 'topic_fit'],
      required: ['check_problem', 'check_features', 'check_flow', 'check_tech'],
    },
    {
      id: 'decision',
      title: { he: 'ישיבת ההכרעה', ar: 'اجتماع اتخاذ القرار' },
      questions: ['decision_change', 'decision_change_note', 'team_decision', 'decision_reason'],
      required: ['decision_change', 'team_decision', 'decision_reason'],
    },
    {
      id: 'visualization',
      title: { he: 'פרומפט להדמיה', ar: 'موجّه للتصوّر البصري' },
      questions: [],
      required: [],
      placeholder: true,
    },
  ],
  // Existing poster fields. A later mapping can add keys; filled poster answers stay untouched.
  posterMap: [
    { answer: 'projectName', sources: ['proposal.name', 'card.product_name'] },
    { answer: 'audience', sources: ['proposal.audience', 'card.audience'] },
    { answer: 'solution', sources: ['proposal.solution', 'card.solution'] },
    { answer: 'problem', sources: ['problem', 'card.problem'] },
    { answer: 'studentNames', sources: ['members'] },
    { answer: 'schoolName', sources: ['school'] },
    { answer: 'className', sources: ['className'] },
  ],
};

export function languageOf(doc = document) {
  return doc.documentElement.lang === 'ar' ? 'ar' : 'he';
}

export function stageById(id, space = RESEARCH_SPACE) {
  return space.stages.find(stage => stage.id === id) || null;
}

export function stageIndex(id, space = RESEARCH_SPACE) {
  return space.stages.findIndex(stage => stage.id === id);
}

export function resolveStageId(savedStage, savedStep, space = RESEARCH_SPACE) {
  if (stageById(savedStage, space)) return savedStage;
  const legacy = space.stages[Number(savedStep)];
  return legacy?.id || space.stages[0]?.id || '';
}

export function answerFilled(value) {
  if (value === true) return true;
  return typeof value === 'string' && value.trim() !== '';
}

export function stageAnswers(card, stage) {
  const source = card && typeof card === 'object' ? card : {};
  return Object.fromEntries(stage.questions.map(id => [id, source[id]]));
}

export function pendingFields(card, stage) {
  if (stage.placeholder) return [];
  const required = [...(stage.required?.length ? stage.required : stage.questions)];
  if (stage.id === 'decision' && card.decision_change === 'refine') {
    required.splice(1, 0, 'decision_change_note');
  }
  return required.filter(key => {
    if (key === 'decision_change') return !['keep', 'refine'].includes(card[key]);
    if (key === 'team_decision') return !['go', 'no_go'].includes(card[key]);
    return !answerFilled(card[key]);
  });
}

export function decisionReady(card = {}) {
  return !pendingFields(card, stageById('decision')).length;
}

export function stageStatus(card, stage) {
  if (stage.placeholder) return 'not_started';
  if (stage.id === 'decision') {
    if (decisionReady(card)) return 'completed';
    return stage.questions.some(id => answerFilled(card?.[id])) ? 'in_progress' : 'not_started';
  }
  const answers = stageAnswers(card, stage);
  const required = stage.required?.length ? stage.required : stage.questions;
  const started = stage.questions.some(id => answerFilled(answers[id]));
  if (required.length && !pendingFields(answers, stage).length) return 'completed';
  if (started) return 'in_progress';
  return 'not_started';
}

export function researchProgress(card, space = RESEARCH_SPACE) {
  const stages = space.stages.map(stage => ({ id: stage.id, status: stageStatus(card, stage) }));
  const counts = { completed: 0, in_progress: 0, not_started: 0 };
  for (const stage of stages) counts[stage.status] += 1;
  const actionable = stages.filter(stage => !stageById(stage.id, space)?.placeholder);
  const suggested = actionable.find(stage => stage.status === 'in_progress')
    || actionable.find(stage => stage.status === 'not_started')
    || null;
  return { stages, counts, total: stages.length, suggested: suggested?.id || stages[0]?.id || '' };
}

export function mergeAnswers(previous, next) {
  const kept = previous && typeof previous === 'object' && !Array.isArray(previous) ? { ...previous } : {};
  const incoming = next && typeof next === 'object' && !Array.isArray(next) ? next : {};
  return { ...kept, ...incoming };
}

export function readPath(state, path) {
  if (path === 'members') return state.members?.join(', ') || '';
  return path.split('.').reduce((value, key) => (value == null ? value : value[key]), state);
}

export function posterPrefill(answers, state, space = RESEARCH_SPACE) {
  const next = { ...answers };
  for (const field of space.posterMap) {
    if (!(field.answer in next) || String(next[field.answer] || '').trim()) continue;
    const value = field.sources.map(path => readPath(state, path)).find(item => typeof item === 'string' && item.trim());
    if (value) next[field.answer] = value;
  }
  return next;
}
