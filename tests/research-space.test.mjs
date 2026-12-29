import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  RESEARCH_SPACE,
  decisionReady,
  mergeAnswers,
  posterPrefill,
  researchProgress,
  resolveStageId,
  stageStatus,
} from '../js/research-space-config.js';

test('current stages keep stable ids and the existing required answers', () => {
  assert.deepEqual(RESEARCH_SPACE.stages.map(stage => stage.id), [
    'idea', 'product-type', 'features', 'user-flow', 'technology', 'review', 'decision', 'visualization',
  ]);
  assert.deepEqual(RESEARCH_SPACE.stages[0].required, ['product_name', 'problem', 'audience', 'solution']);
  assert.equal(RESEARCH_SPACE.title.he, 'מרחב החקר | פורצות דרך');
  assert.equal(RESEARCH_SPACE.title.ar, 'مساحة البحث | رائدات الطريق');
});

test('progress distinguishes completed, in progress and not started stages', () => {
  const card = { product_name: 'מנורה', problem: 'חושך' };
  assert.equal(stageStatus(card, RESEARCH_SPACE.stages[0]), 'in_progress');
  assert.equal(stageStatus(card, RESEARCH_SPACE.stages[1]), 'not_started');
  const done = {
    product_name: 'מנורה', problem: 'חושך', audience: 'תלמידות', solution: 'אור',
  };
  assert.equal(stageStatus(done, RESEARCH_SPACE.stages[0]), 'completed');
  const progress = researchProgress(done);
  assert.equal(progress.counts.completed, 1);
  assert.equal(progress.suggested, 'product-type');
  assert.equal(progress.total, RESEARCH_SPACE.stages.length);
});

test('a saved stage id survives reordering, and a legacy step still resolves', () => {
  const reordered = {
    ...RESEARCH_SPACE,
    stages: [RESEARCH_SPACE.stages[1], RESEARCH_SPACE.stages[0], ...RESEARCH_SPACE.stages.slice(2)],
  };
  assert.equal(resolveStageId('idea', 1, reordered), 'idea');
  assert.equal(resolveStageId('', 0), 'idea');
  assert.equal(resolveStageId('missing', 2), 'features');
});

test('adding a later stage keeps answers already stored under stable ids', () => {
  const card = {
    product_name: 'מנורה',
    problem: 'חושך',
    audience: 'תלמידות',
    solution: 'אור',
    future_answer: 'נשמר',
  };
  const expanded = {
    ...RESEARCH_SPACE,
    stages: [
      ...RESEARCH_SPACE.stages,
      { id: 'later', title: { he: 'המשך', ar: 'متابعة' }, questions: ['future_answer'], required: ['future_answer'] },
    ],
  };
  const merged = mergeAnswers(card, { product_name: 'מנורה חדשה' });
  assert.equal(merged.future_answer, 'נשמר');
  assert.equal(merged.problem, 'חושך');
  const progress = researchProgress(merged, expanded);
  assert.equal(progress.total, 9);
  assert.equal(progress.stages.at(-1).status, 'completed');
  assert.equal(progress.counts.completed, 2);
});

test('poster prefill fills only empty fields and keeps answers already edited on the poster', () => {
  const filled = posterPrefill(
    { projectName: 'שם שכבר נערך', audience: '', problem: '  ', solution: '', studentNames: '', schoolName: '', className: '' },
    {
      proposal: { name: 'מנורה', audience: 'תלמידות', solution: 'אור' },
      problem: 'חושך',
      members: ['נועה', 'מאיה'],
      school: 'אלון',
      className: 'ט',
      card: { product_name: 'שם מהכרטיס', audience: 'קהל מהכרטיס' },
    },
  );
  assert.equal(filled.projectName, 'שם שכבר נערך');
  assert.equal(filled.audience, 'תלמידות');
  assert.equal(filled.problem, 'חושך');
  assert.equal(filled.studentNames, 'נועה, מאיה');
  assert.equal(filled.schoolName, 'אלון');
  assert.equal(filled.className, 'ט');
  assert.equal(filled.solution, 'אור');
});


test('guided answer keys remain stable and partial feature classification does not complete a stage', () => {
  const stage = RESEARCH_SPACE.stages[2];
  assert.equal(stageStatus({essential_1_choices:'identify'}, stage), 'in_progress');
  assert.equal(stageStatus({essential_1:'מזהה פריט', essential_2:'שולח התראה', essential_3:'מעדכן רשימה'}, stage), 'completed');
  const audience = mergeAnswers({audience:'תלמידות',audience_choices:'teens',audience_detail:'תלמידות'}, {solution:'פתרון'});
  assert.equal(audience.audience_choices,'teens');
  assert.equal(audience.audience_detail,'תלמידות');
});


test('decision records both outcomes without opening the future prompt stage', () => {
  const stage = RESEARCH_SPACE.stages.find(s => s.id === 'decision');
  const future = RESEARCH_SPACE.stages.find(s => s.id === 'visualization');
  const go = {decision_change:'keep',team_decision:'go',decision_reason:'מוכנות'};
  assert.equal(decisionReady(go),true);
  assert.equal(stageStatus(go,stage),'completed');
  assert.equal(stageStatus({...go,team_decision:'no_go'},stage),'completed');
  assert.equal(stageStatus({...go,decision_change:'refine'},stage),'in_progress');
  assert.equal(stageStatus({...go,decision_change:'refine',decision_change_note:'שיפור'},stage),'completed');
  assert.equal(stageStatus({...go,team_decision:'invalid'},stage),'in_progress');
  assert.equal(stageStatus(go,future),'not_started');
  assert.equal(future.placeholder,true);
  assert.deepEqual(future.questions,[]);
});
