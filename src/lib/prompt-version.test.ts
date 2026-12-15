import { afterEach, expect, it, vi } from 'vitest';
import { getLessons, type Lesson } from './lesson-data';
import { stageSpecFor, validateLessonPlan, type Plan } from './lesson-plan';
import { LEGACY_LESSON_PLAN_SYSTEM_PROMPT } from './lesson-prompt-legacy.server';
import { buildSystemPrompt, generatePlan, generateFreePlan } from './generate-plan.server';
import type { PromptVersion } from './prompt-versions';
import { ABSENT, ATTACHMENT_NOTE, REQUEST_LABELS } from './lesson-request.server';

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
  expect(validateLessonPlan(plan, lesson, false, 45, 'v0712')).toContain('Нет материалов этапа 1');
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
/** Reads the text template of the user message back into its parameters. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function sent(call = 0): any {
  const message = String(stream.mock.calls[call]?.[1]);
  const marks = Object.entries(REQUEST_LABELS).map(([key, label]) => ({ key, label, at: message.search(new RegExp(`(?:^|\\n\\n)${label}:`)) })).filter(m => m.at >= 0).sort((a, b) => a.at - b.at);
  const out: Record<string, any> = { message };
  marks.forEach((m, i) => {
    const raw = message.slice(message.indexOf(`${m.label}:`, m.at) + m.label.length + 1, marks[i + 1]?.at ?? message.length).trim();
    const value = ['additionalPrompt', 'attachmentText', 'correction'].includes(m.key) ? raw.split('\n\n' + ATTACHMENT_NOTE)[0] : raw;
    if (value === ABSENT) out[m.key] = null;
    else if (['reference', 'courseProgram', 'basePlan', 'service'].includes(m.key)) out[m.key] = JSON.parse(value!.split('\n\n')[0]!);
    else out[m.key] = m.key === 'durationMinutes' ? Number(value) : value;
  });
  return out;
}
const contractAnswer = (titles: string[], minutes: number[]) => ({
  goal: 'Научиться применять способ.', objectives: ['Применить способ.', 'Проверить результат.'],
  educationalResults: ['Решать задачи изученным способом'], keyConcepts: ['способ'], newConcepts: ['новый способ'],
  stages: titles.map((title, i) => ({ title, durationMinutes: minutes[i] ?? 0, goal: 'Проверить способ.', teacherActivity: 'Предложите задачу.', studentActivity: 'Решают задачу и объясняют решение.', result: 'Получен и проверен ответ.', materials: i === 0 ? ['Рабочий лист'] : [] })),
});
it('exchanges catalog data with the model by the current contract', async () => {
  vi.stubEnv('PENROUTER_API_KEY', 'test-key');
  const lesson = lessonFixture();
  const spec = stageSpecFor(lesson.lessonType, 45)!;
  stream.mockResolvedValue(JSON.stringify(contractAnswer(spec.names, spec.minutes)));
  const result = await generatePlan(1);
  expect(stream).toHaveBeenCalledTimes(1);
  const input = sent();
  expect(input).toMatchObject({ operation: 'generate_from_reference', topic: lesson.lessonTopic, subject: 'Математика', grade: '6 класс', lessonType: 'Изучение нового', durationMinutes: 45, additionalPrompt: null, basePlan: null });
  expect(input.reference.lessonGoal).toBe(lesson.goal);
  expect(input.courseProgram).toHaveLength(getLessons('Математика', '6 класс').length);
  expect(input.courseProgram[0]?.id).toBe(input.reference.id);
  expect(result.lessonStages).toHaveLength(8);
  expect(result.lesson).toMatchObject({ number: 1, title: lesson.lessonTopic, lessonType: lesson.lessonType, durationMinutes: 45 });
  expect(result.homework.content).toBe('');
  expect(result.lessonStages[0]?.content).toContain('**Материалы:**\n\n- Рабочий лист');
  expect(result.lessonStages[1]?.content).toContain('**Материалы:**\n\n—');
});
it('marks changed catalog parameters as adaptation and passes the wishes', async () => {
  vi.stubEnv('PENROUTER_API_KEY', 'test-key');
  const spec = stageSpecFor(lessonFixture().lessonType, 60)!;
  stream.mockResolvedValue(JSON.stringify(contractAnswer(spec.names, spec.minutes)));
  await generatePlan(1, 'Математика', '6 класс', 60, 'Больше работы в парах');
  expect(sent()).toMatchObject({ operation: 'adapt', durationMinutes: 60, additionalPrompt: 'Больше работы в парах' });
});
it('asks for a correction when the answer has fields outside the contract', async () => {
  vi.stubEnv('PENROUTER_API_KEY', 'test-key');
  const spec = stageSpecFor(lessonFixture().lessonType, 45)!;
  const good = contractAnswer(spec.names, spec.minutes);
  stream.mockResolvedValueOnce(JSON.stringify({ ...good, homework: 'Решить задачи' })).mockResolvedValueOnce(JSON.stringify(good));
  await generatePlan(1);
  expect(stream).toHaveBeenCalledTimes(2);
  expect(sent(1).correction).toContain('Лишние поля');
});
it('rejects an answer whose stage minutes do not total the chosen duration', async () => {
  vi.stubEnv('PENROUTER_API_KEY', 'test-key');
  const spec = stageSpecFor(lessonFixture().lessonType, 45)!;
  stream.mockResolvedValue(JSON.stringify(contractAnswer(spec.names, spec.minutes.map((m, i) => i === 0 ? m + 1 : m))));
  await expect(generatePlan(1)).rejects.toThrow('Не удалось проверить готовый план');
});
it('adapts a reference lesson to a type the teacher chose instead of the reference one', async () => {
  vi.stubEnv('PENROUTER_API_KEY', 'test-key');
  const lesson = lessonFixture();
  const spec = stageSpecFor('Контроль и оценивание результатов', 45)!;
  stream.mockResolvedValue(JSON.stringify(contractAnswer(spec.names, spec.minutes)));
  const basePlan = { title: lesson.lessonTopic, subject: 'Математика', grade: '6 класс', lessonType: 'Изучение нового', durationMinutes: 45, goal: 'Цель', keyConcepts: [], newConcepts: [], educationalResults: [], objectives: [], stages: [] };
  const result = await generatePlan(1, 'Математика', '6 класс', 45, undefined, 'v0712', { lessonType: 'Контроль и оценивание результатов', basePlan });
  const input = sent();
  expect(input).toMatchObject({ operation: 'adapt', lessonType: 'Контроль и оценивание', basePlan: { title: lesson.lessonTopic } });
  expect(input.reference.lessonType).toBe('Изучение нового');
  expect(input.service.requiredStages.names).toHaveLength(5);
  expect(result.lessonStages).toHaveLength(5);
  expect(result.lesson.lessonType).toBe('Контроль и оценивание результатов');
});
it('does not send a base plan when nothing in the reference lesson was changed', async () => {
  vi.stubEnv('PENROUTER_API_KEY', 'test-key');
  const lesson = lessonFixture();
  const spec = stageSpecFor(lesson.lessonType, 45)!;
  stream.mockResolvedValue(JSON.stringify(contractAnswer(spec.names, spec.minutes)));
  await generatePlan(1, 'Математика', '6 класс', 45, undefined, 'v0712', { lessonType: lesson.lessonType, basePlan: { title: 'x', subject: 'x', grade: 'x', lessonType: 'x', durationMinutes: 45, goal: '', keyConcepts: [], newConcepts: [], educationalResults: [], objectives: [], stages: [] } });
  expect(sent()).toMatchObject({ operation: 'generate_from_reference', basePlan: null });
});
it('passes the similar reference row for a teacher\'s own topic in a subject with a programme', async () => {
  vi.stubEnv('PENROUTER_API_KEY', 'test-key');
  const lesson = lessonFixture(39);
  const spec = stageSpecFor('Изучение и освоение нового', 45)!;
  stream.mockResolvedValue(JSON.stringify(contractAnswer(spec.names, spec.minutes)));
  const result = await generateFreePlan({ subject: 'Математика', grade: '6 класс', topic: lesson.lessonTopic.toLocaleUpperCase('ru') });
  const input = sent();
  expect(input.operation).toBe('generate');
  expect(input.reference.number).toBe(39);
  expect(input.courseProgram).toHaveLength(getLessons('Математика', '6 класс').length);
  expect(result.lesson.title).toBe(lesson.lessonTopic.toLocaleUpperCase('ru'));
});
it('sends a free topic without a chosen type as «Изучение нового»', async () => {
  vi.stubEnv('PENROUTER_API_KEY', 'test-key');
  const learning = stageSpecFor('Изучение и освоение нового', 45)!;
  stream.mockResolvedValue(JSON.stringify(contractAnswer(learning.names, learning.minutes)));
  const result = await generateFreePlan({ subject: 'Астрономия', grade: '10 класс', topic: 'Фазы Луны', goal: 'Объяснять смену фаз' });
  const input = sent();
  expect(input).toMatchObject({ operation: 'generate', topic: 'Фазы Луны', lessonType: 'Изучение нового', reference: null, courseProgram: null });
  expect(input).not.toHaveProperty('source_mode');
  expect(input.service.requiredStages.names).toHaveLength(8);
  expect(input.additionalPrompt).toContain('Объяснять смену фаз');
  expect(result.lesson.lessonType).toBe('Изучение и освоение нового');
  expect(result.lessonStages).toHaveLength(8);
});
it('passes the attached material apart from the wishes and treats it as adaptation', async () => {
  vi.stubEnv('PENROUTER_API_KEY', 'test-key');
  const spec = stageSpecFor(lessonFixture().lessonType, 45)!;
  stream.mockResolvedValue(JSON.stringify(contractAnswer(spec.names, spec.minutes)));
  await generatePlan(1, 'Математика', '6 класс', 45, 'Работа в парах', 'v0712', { attachmentText: 'Задание из файла' });
  expect(sent()).toMatchObject({ operation: 'adapt', additionalPrompt: 'Работа в парах', attachmentText: 'Задание из файла' });
  stream.mockClear();
  const learning = stageSpecFor('Изучение и освоение нового', 45)!;
  stream.mockResolvedValue(JSON.stringify(contractAnswer(learning.names, learning.minutes)));
  await generateFreePlan({ subject: 'Астрономия', grade: '10 класс', topic: 'Фазы Луны', attachmentText: 'Текст файла' });
  expect(sent()).toMatchObject({ operation: 'generate', attachmentText: 'Текст файла', additionalPrompt: null });
});

it('adds the attachment note only when a file is attached', async () => {
  vi.stubEnv('PENROUTER_API_KEY', 'test-key');
  const spec = stageSpecFor(lessonFixture().lessonType, 45)!;
  stream.mockResolvedValue(JSON.stringify(contractAnswer(spec.names, spec.minutes)));
  await generatePlan(1);
  expect(sent().message).not.toContain(ATTACHMENT_NOTE);
  await generatePlan(1, 'Математика', '6 класс', 45, undefined, 'v0712', { attachmentText: 'Задание из файла' });
  expect(sent(1).message).toContain(ATTACHMENT_NOTE);
});
it('regenerates only the lesson flow from the current plan and the teacher\'s request', async () => {
  vi.stubEnv('PENROUTER_API_KEY', 'test-key');
  const lesson = lessonFixture();
  const spec = stageSpecFor(lesson.lessonType, 45)!;
  const answer = contractAnswer(spec.names, spec.minutes);
  const basePlan = { title: lesson.lessonTopic, subject: 'Математика', grade: '6 класс', lessonType: 'Изучение нового', durationMinutes: 45, goal: 'Цель учителя', keyConcepts: ['понятие учителя'], newConcepts: ['новое понятие учителя'], educationalResults: ['Результат учителя'], objectives: ['Задача учителя'], stages: answer.stages };
  stream.mockResolvedValueOnce(JSON.stringify(answer)).mockResolvedValueOnce(JSON.stringify({ stages: answer.stages.map(s => ({ ...s, teacherActivity: 'Новый сценарий.' })) }));
  const result = await generatePlan(1, 'Математика', '6 класс', 45, undefined, 'v0712', { basePlan, regenerate: { request: 'Добавь работу в парах' } });
  // A full plan instead of the stages is sent back for correction.
  expect(stream).toHaveBeenCalledTimes(2);
  const message = sent().message as string;
  expect(message).toContain('Запрос учителя:\nДобавь работу в парах');
  expect(message).toContain('"goal":"Цель учителя"');
  expect(sent().basePlan).toBeNull();
  expect(result.lessonStages).toHaveLength(8);
  expect(result.lessonStages[0]?.content).toContain('Новый сценарий.');
  expect(result.goal.content).toContain('Цель учителя');
  expect(result.keyConcepts.table).toContain('| понятие учителя | новое понятие учителя |');
});
