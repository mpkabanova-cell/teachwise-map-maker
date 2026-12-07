import { afterEach, expect, it, vi } from 'vitest';
import { getLessons, type Lesson } from './lesson-data';
import { stageSpecFor, validateLessonPlan, type Plan } from './lesson-plan';
import { LEGACY_LESSON_PLAN_SYSTEM_PROMPT } from './lesson-prompt-legacy.server';
import { buildSystemPrompt, generatePlan, generateFreePlan } from './generate-plan.server';
import type { PromptVersion } from './prompt-versions';

const { stream } = vi.hoisted(() => ({ stream: vi.fn() }));
vi.mock('./lesson-gateway.server', () => ({ createLessonGateway: () => ({ stream }) }));
vi.mock('./lesson-digests.server', () => ({ loadDigests: async () => [], saveDigest: async () => {} }));
vi.mock('./lesson-context', () => ({ buildLessonContext: () => ({}), checkAgainstContext: () => [], makeDigest: () => ({}) }));
afterEach(() => { vi.unstubAllEnvs(); stream.mockReset(); });

function lessonFixture(number = 1): Lesson {
  const lesson = getLessons('Математика', '6 класс').find(row => row.lessonNumber === number);
  if (!lesson) throw new Error('Missing fixture lesson');
  return lesson;
}
function planFixture(lesson: Lesson, version: PromptVersion): Plan {
  const spec = stageSpecFor(lesson.lessonType, 45, version);
  if (!spec) throw new Error('Missing stage schema');
  return {
    lesson: { number: lesson.lessonNumber, title: lesson.lessonTopic, subject: lesson.subject, grade: lesson.grade, section: lesson.unitTopic, lessonType: lesson.lessonType, durationMinutes: 45, quarter: lesson.quarter, week: lesson.week },
    goal: { content: `## Цель урока\n${lesson.goal}` },
    objectives: { content: '## Задачи урока\n1. Применить способ.' },
    plannedResults: { title: '## Планируемые результаты', table: '| Группа результатов | Содержание |\n|---|---|\n| Предметные | Решают задачу. |' },
    keyConcepts: { title: '## Понятия урока', table: `| Основные понятия | Новые понятия |\n|---|---|\n| ${lesson.keyConcepts.join('; ') || '—'} | ${lesson.newConcepts.join('; ') || '—'} |` },
    prerequisites: { title: '## Опорные знания и умения', content: '1. Выполняют вычисления.' },
    lessonStages: spec.names.map((name, i) => ({ id: `stage-${i + 1}`, durationMinutes: spec.minutes[i] ?? 0, content: `### ${i + 1}. ${name}\n**Цель этапа:** Проверить способ.\n**Деятельность учителя**\nПредложите задачу.\n**Деятельность учащихся**\nРешают задачу.\n**Результат этапа:** Получен ответ.${version === 'old' ? '' : '\n**Материалы:** Лист.'}` })),
    lessonContent: { title: '## Содержание урока', content: 'Содержание распределено по этапам урока.' },
    homework: { content: '' },
  };
}

it('uses exactly the uploaded old prompt without newer system extensions', () => {
  expect(buildSystemPrompt(45, 'old')).toBe(LEGACY_LESSON_PLAN_SYSTEM_PROMPT);
  expect(buildSystemPrompt(60, 'old')).toBe(LEGACY_LESSON_PLAN_SYSTEM_PROMPT);
  expect(buildSystemPrompt(45, 'v0712')).not.toBe(LEGACY_LESSON_PLAN_SYSTEM_PROMPT);
});
it.each([
  ['Изучение и освоение нового', [3, 5, 4, 2, 12, 7, 7, 5]],
  ['Закрепление и применение', [3, 5, 5, 8, 10, 7, 4, 3]],
  ['Систематизация и обобщение', [3, 5, 5, 7, 8, 9, 5, 3]],
  ['Контроль и оценивание результатов', [3, 5, 30, 4, 3]],
] as const)('uses the uploaded old timing for %s', (type, minutes) => {
  expect(stageSpecFor(type, 45, 'old')?.minutes).toEqual(minutes);
  expect(stageSpecFor(type, 60, 'old')?.minutes.reduce((sum, n) => sum + n, 0)).toBe(60);
});
it('maps old application lessons to generalization, as required by the old prompt', () => {
  expect(stageSpecFor('урок применения знаний', 45, 'old')).toEqual(stageSpecFor('Систематизация и обобщение', 45, 'old'));
});
it('validates old detailed stages without imposing current materials or compact stages', () => {
  const lesson = lessonFixture();
  const plan = planFixture(lesson, 'old');
  expect(plan.lessonStages).toHaveLength(8);
  expect(validateLessonPlan(plan, lesson, false, 45, 'old')).toEqual([]);
  expect(validateLessonPlan(plan, lesson, false, 45, 'v0712')).toContain('Неверное число этапов');
});
it('keeps the old methodology for catalog generation, including lesson 39', async () => {
  vi.stubEnv('PENROUTER_API_KEY', 'test-key');
  const lesson = lessonFixture(39);
  stream.mockResolvedValue(JSON.stringify(planFixture(lesson, 'old')));
  const result = await generatePlan(39, 'Математика', '6 класс', 45, undefined, 'old');
  expect(result.lessonStages).toHaveLength(8);
  expect(stream).toHaveBeenCalledTimes(1);
  expect(stream.mock.calls[0]?.[0]).toBe(LEGACY_LESSON_PLAN_SYSTEM_PROMPT);
  const input = JSON.parse(String(stream.mock.calls[0]?.[1])) as { requiredStages: { minutes: number[] } };
  expect(input.requiredStages.minutes).toEqual([3, 5, 4, 2, 12, 7, 7, 5]);
});
it('keeps the old methodology for free generation', async () => {
  vi.stubEnv('PENROUTER_API_KEY', 'test-key');
  const lesson = { ...lessonFixture(), lessonNumber: 0, lessonTopic: 'Своя тема', lessonType: 'Изучение и освоение нового', quarter: 0, week: 0, goal: '', keyConcepts: [], newConcepts: [] };
  stream.mockResolvedValue(JSON.stringify(planFixture(lesson, 'old')));
  const result = await generateFreePlan({ subject: lesson.subject, grade: lesson.grade, topic: lesson.lessonTopic, lessonType: lesson.lessonType, promptVersion: 'old' });
  expect(result.lessonStages).toHaveLength(8);
  expect(stream.mock.calls[0]?.[0]).toBe(LEGACY_LESSON_PLAN_SYSTEM_PROMPT);
});
it('keeps the current compact methodology unchanged', async () => {
  vi.stubEnv('PENROUTER_API_KEY', 'test-key');
  const lesson = lessonFixture();
  stream.mockResolvedValue(JSON.stringify(planFixture(lesson, 'v0712')));
  const result = await generatePlan(1);
  expect(result.lessonStages).toHaveLength(4);
  expect(stream).toHaveBeenCalledTimes(1);
});