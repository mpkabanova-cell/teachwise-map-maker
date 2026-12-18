import { expect, it } from 'vitest';
import { modelPlanToPlan, parseModelPlan } from './plan-contract';
import { planToEditor } from './plan-model';

const answer = {
  goal: 'Научиться находить среднее арифметическое.',
  objectives: ['1. Вычислять среднее арифметическое', 'Проверять результат'],
  educationalResults: ['Находить среднее арифметическое; объяснять способ'],
  keyConcepts: ['среднее арифметическое', 'среднее арифметическое', 'сумма'],
  newConcepts: ['среднее арифметическое', 'среднее арифметическое'],
  stages: [{ title: '1. Мотивация', durationMinutes: 45, goal: 'Вызвать интерес.', teacherActivity: '**Деятельность учителя** Предложите задачу: \\(\\frac{3+5}{2}\\).\n\n1. Спросите ответ.', studentActivity: 'Вычисляют и объясняют.', result: 'Получен ответ 4.', materials: [] }],
};
const meta = { number: 0, title: 'Среднее арифметическое', subject: 'Математика', grade: '5 класс', section: '', lessonType: 'Мотивация и организация учебной деятельности', durationMinutes: 45, quarter: 0, week: 0 };

it('accepts only the keys of the unified contract', () => {
  expect(parseModelPlan(answer).errors).toEqual([]);
  expect(parseModelPlan({ ...answer, lessonContent: 'x' }).errors[0]).toContain('Лишние поля');
  expect(parseModelPlan({ ...answer, plannedResults: { subject: ['x'] } }).errors[0]).toContain('Лишние поля');
  const { keyConcepts: _omitted, ...withoutConcepts } = answer;
  expect(parseModelPlan(withoutConcepts).errors).toContain('Нет обязательного поля keyConcepts');
  const { newConcepts: _omittedNew, ...withoutNewConcepts } = answer;
  expect(parseModelPlan(withoutNewConcepts).errors).toContain('Нет обязательного поля newConcepts');
  expect(parseModelPlan({ ...answer, newConcepts: [] }).errors).toEqual([]);
  expect(parseModelPlan({ ...answer, stages: [{ ...answer.stages[0], durationMinutes: 4.5 }] }).errors).toContain('Неверное значение поля stages.0.durationMinutes');
});

it('builds the stored plan from the contract and keeps every stage field for the editor', () => {
  const parsed = parseModelPlan(answer);
  if (!parsed.plan) throw new Error('Contract fixture rejected');
  const plan = modelPlanToPlan(parsed.plan, meta);
  expect(plan.lesson).toEqual(meta);
  expect(plan.objectives.content).toBe('## Задачи урока\n\n- Вычислять среднее арифметическое\n- Проверять результат');
  expect(plan.homework.content).toBe('');
  expect(plan.lessonStages[0]?.content.match(/Деятельность учителя/g)).toHaveLength(1);
  const editor = planToEditor(plan);
  expect(editor.stages[0]).toMatchObject({ title: 'Мотивация', minutes: 45 });
  expect(editor.stages[0]?.scenario).toContain('data-tex');
  expect(editor.stages[0]?.students).toContain('Вычисляют');
  expect(editor.stages[0]?.result).toContain('Получен ответ 4');
  expect(editor.concepts.match(/<li>/g)).toHaveLength(2);
  expect(editor.newConcepts.match(/<li>/g)).toHaveLength(1);
  expect(editor.newConcepts).toContain('среднее арифметическое');
  expect(editor.results.map(r => r.label)).toEqual(['Предметные']);
});

it('keeps new concepts inside key concepts, as the prompt of 18.12 requires', () => {
  const stage = { title: 'Этап', durationMinutes: 45, goal: 'Цель', teacherActivity: 'Предложите задачу.', studentActivity: 'Решают.', result: 'Ответ получен.', materials: [] };
  const base = { goal: 'Цель', objectives: ['Задача'], educationalResults: ['Результат'], stages: [stage] };
  expect(parseModelPlan({ ...base, keyConcepts: ['сумма'], newConcepts: ['Среднее арифметическое'] }).plan?.keyConcepts).toEqual(['сумма', 'Среднее арифметическое']);
  expect(parseModelPlan({ ...base, keyConcepts: ['сумма', 'среднее арифметическое'], newConcepts: ['Среднее арифметическое'] }).plan?.keyConcepts).toEqual(['сумма', 'среднее арифметическое']);
});
