// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { modelPlanToPlan, planJsonSchema } from './plan-contract';
import { editorToCardPlan, editorToMarkdown, editorToPlanJson, planToEditor, toEditorPlan } from './plan-model';

const model = {
  goal: 'Научиться находить среднее арифметическое.', keyConcepts: ['сумма', 'количество чисел'], newConcepts: ['среднее арифметическое'],
  educationalResults: ['Находить среднее арифметическое', 'Объяснять способ'], objectives: ['Вычислять среднее', 'Проверять результат'],
  stages: [{ title: 'Мотивация', durationMinutes: 45, goal: 'Вызвать интерес.', teacherActivity: 'Предложите задачу: \\(\\frac{3+5}{2}\\).', studentActivity: 'Вычисляют.', result: 'Получен ответ 4.', materials: ['Карточки', 'Доска'] }],
};
const meta = { number: 0, title: 'Среднее арифметическое', subject: 'Математика', grade: '5 класс', section: '', lessonType: 'Изучение и освоение нового', durationMinutes: 45, quarter: 0, week: 0 };

it('exports the plan in the service JSON shape with the lesson constants and separate stage fields', () => {
  const json = editorToPlanJson(planToEditor(modelPlanToPlan(model, meta)));
  expect(Object.keys(json)).toEqual(['title', 'subject', 'grade', 'lessonType', 'durationMinutes', 'goal', 'keyConcepts', 'newConcepts', 'educationalResults', 'objectives', 'stages']);
  expect(json).toMatchObject({ title: 'Среднее арифметическое', subject: 'Математика', grade: '5 класс', lessonType: 'Изучение нового', durationMinutes: 45, goal: model.goal, keyConcepts: model.keyConcepts, newConcepts: model.newConcepts, educationalResults: model.educationalResults, objectives: model.objectives });
  expect(json.stages[0]).toMatchObject({ title: 'Мотивация', durationMinutes: 45, goal: 'Вызвать интерес.', studentActivity: 'Вычисляют.', result: 'Получен ответ 4.', materials: ['Карточки', 'Доска'] });
  expect(json.stages[0]?.teacherActivity).toContain('\\(\\frac{3+5}{2}\\)');
  expect(planJsonSchema.safeParse(json).success).toBe(true);
  expect(editorToCardPlan(planToEditor(modelPlanToPlan(model, meta)))?.keyConcepts.table).toContain('| сумма; количество чисел | среднее арифметическое |');
});

it('restores separate new concepts in an editor draft saved before the field existed', () => {
  const editor = planToEditor(modelPlanToPlan(model, meta));
  const { newConcepts: _newConcepts, labels, ...oldDraft } = editor;
  const { newConcepts: _newConceptsLabel, ...oldLabels } = labels;
  const restored = toEditorPlan({ ...oldDraft, labels: oldLabels });
  expect(restored.newConcepts).toContain('среднее арифметическое');
  expect(restored.concepts).not.toContain('среднее арифметическое');
  expect(restored.labels.newConcepts).toBe('Новые понятия');
  expect(editorToPlanJson(restored).newConcepts).toEqual(['среднее арифметическое']);
});

it('leaves out empty new concepts and empty stage materials, and keeps a Markdown table', () => {
  const plan = modelPlanToPlan({ ...model, newConcepts: [], stages: [{ ...model.stages[0]!, materials: [], teacherActivity: 'Заполните таблицу:\n\n| Число | Квадрат |\n|---|---|\n| 2 | 4 |' }] }, meta);
  const editor = planToEditor(plan);
  const md = editorToMarkdown(editor);
  expect(md).toContain('### Ключевые понятия');
  expect(md).not.toContain('Новые понятия');
  expect(md).not.toContain('**Материалы:**');
  expect(editor.stages[0]?.scenario).toContain('<table>');
  expect(md).toContain('| Число | Квадрат |\n|---|---|\n| 2 | 4 |');
  expect(editorToPlanJson(editor)).toMatchObject({ newConcepts: [], stages: [{ materials: [] }] });
});
