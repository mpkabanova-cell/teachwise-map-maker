// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { applyAssistantPlan, buildSelection, editorToAssistantPlan } from './assistant-plan';
import { modelPlanToPlan } from './plan-contract';
import { planToEditor } from './plan-model';

const stage = (title: string, durationMinutes: number) => ({ title, durationMinutes, goal: 'Цель этапа', teacherActivity: `Предложите задачу: \\(\\frac{1}{2}\\) от 10.\n\nСпросите ответ.`, studentActivity: 'Решают', result: 'Решили', materials: ['Карточка'] });
const editor = () => planToEditor(modelPlanToPlan({ goal: 'Научиться', objectives: ['Ввести понятие'], educationalResults: ['Находить долю'], keyConcepts: ['доля'], newConcepts: [], stages: [stage('Мотивация', 20), stage('Закрепление', 25)] },
  { number: 0, title: 'Доли', subject: 'Математика', grade: '5 класс', section: '', lessonType: 'Изучение и освоение нового', durationMinutes: 45, quarter: 0, week: 0 }));

it('rewrites only the fields the assistant changed and reports them for highlighting', () => {
  const before = editor();
  const sent = editorToAssistantPlan(before);
  const next = structuredClone(sent);
  next.stages[1]!.teacherActivity = 'Организуйте работу в парах.';
  next.stages[0]!.durationMinutes = 15; next.stages[1]!.durationMinutes = 30;
  next.objectives = [...sent.objectives, 'Организовать работу в парах'];
  const { plan, changes, removed } = applyAssistantPlan(before, sent, next);
  expect(Object.keys(changes).sort()).toEqual(['objectives', 'stages.stage-1.durationMinutes', 'stages.stage-2.durationMinutes', 'stages.stage-2.teacherActivity']);
  expect(plan.stages[0]!.scenario).toBe(before.stages[0]!.scenario);
  expect(plan.stages[0]!.minutes).toBe(15);
  expect(plan.stages[1]!.scenario).toContain('Организуйте работу в парах');
  expect(plan.header.goal).toBe(before.header.goal);
  expect(plan.concepts).toBe(before.concepts);
  expect(removed).toEqual([]);
});

it('adds new stages, drops removed ones and reads $…$ formulas', () => {
  const before = editor();
  const sent = editorToAssistantPlan(before);
  const next = { ...sent, stages: [{ ...sent.stages[0]!, durationMinutes: 30 }, { id: 'stage-3', title: 'Рефлексия', durationMinutes: 15, goal: 'Подвести итог', teacherActivity: 'Спросите, чему равно $\\frac{1}{4}$ от 8.', studentActivity: 'Отвечают', result: 'Итог', materials: [] }] };
  const { plan, removed, changes } = applyAssistantPlan(before, sent, next);
  expect(plan.stages.map(s => s.id)).toEqual(['stage-1', 'stage-3']);
  expect(plan.stages[1]!.scenario).toContain('data-tex="\\frac{1}{4}"');
  expect(removed).toEqual(['Закрепление']);
  expect(changes['stages.stage-3.teacherActivity']).toBe('');
});

it('reverts only the assistant edit and preserves the teacher’s other changes', () => {
  const before = editor();
  const sent = editorToAssistantPlan(before);
  const next = structuredClone(sent);
  next.stages[1]!.teacherActivity = 'Организуйте работу в парах.';
  next.objectives = [...sent.objectives, 'Организовать работу в парах'];
  const proposed = applyAssistantPlan(before, sent, next).plan;
  const withTeacherEdits = { ...proposed, header: { ...proposed.header, goal: 'Цель, уточнённая учителем' }, stages: proposed.stages.map((s, i) => i === 0 ? { ...s, students: 'Ответ учителя после генерации' } : s) };
  const restored = applyAssistantPlan(withTeacherEdits, next, sent).plan;
  expect(restored.stages[1]!.scenario).toBe(before.stages[1]!.scenario);
  expect(restored.objectives).toBe(before.objectives);
  expect(restored.header.goal).toBe('Цель, уточнённая учителем');
  expect(restored.stages[0]!.students).toBe('Ответ учителя после генерации');
});

it('builds the selection in the plan’s own structure with stage ids', () => {
  expect(buildSelection([{ field: 'stages.stage-3.teacherActivity', text: 'В библиотеке 360 книг' }, { field: 'goal', text: 'Применять проценты' }, { field: 'objectives', text: 'Ввести' }]))
    .toEqual({ stages: [{ id: 'stage-3', teacherActivity: 'В библиотеке 360 книг' }], goal: 'Применять проценты', objectives: ['Ввести'] });
  expect(buildSelection([])).toBeUndefined();
});
