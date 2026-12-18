import { afterEach, expect, it, vi } from 'vitest';
import { getLessons, type Lesson } from './lesson-data';
import { stageSpecFor } from './lesson-plan';
import { REGENERATION_SYSTEM_PROMPT } from './regeneration-prompt.server';
import { LESSON_PLAN_SYSTEM_PROMPT } from './lesson-prompt.server';
import { buildSystemPrompt, generatePlan, generateFreePlan } from './generate-plan.server';
import { ABSENT, ATTACHMENT_NOTE, REQUEST_LABELS } from './lesson-request.server';

const { stream, gateway } = vi.hoisted(() => {
  const stream = vi.fn();
  return { stream, gateway: vi.fn(() => ({ stream })) };
});
vi.mock('./lesson-gateway.server', () => ({ createLessonGateway: gateway }));
vi.mock('./lesson-digests.server', () => ({ loadDigests: async () => [], saveDigest: async () => {} }));
vi.mock('./lesson-context', () => ({ buildLessonContext: () => ({}), checkAgainstContext: () => [], makeDigest: () => ({}), preloadLessonContext: async () => undefined }));
afterEach(() => { vi.unstubAllEnvs(); stream.mockReset(); gateway.mockClear(); });

function lessonFixture(number = 1): Lesson {
  const lesson = getLessons('Математика', '6 класс').find(row => row.lessonNumber === number);
  if (!lesson) throw new Error('Missing fixture lesson');
  return lesson;
}
it('builds generation only from the latest uploaded prompt', () => {
  expect(buildSystemPrompt(45)).toContain(LESSON_PLAN_SYSTEM_PROMPT);
  expect(buildSystemPrompt(45)).toContain('этот урок длится ровно 45 минут');
});
/** Reads the text template of the user message back into its parameters. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function sent(call = 0): any {
  const message = String(stream.mock.calls[call]?.[1]);
  const marks = Object.entries(REQUEST_LABELS).map(([key, label]) => ({ key, label, at: message.search(new RegExp(`(?:^|\\n\\n)${label}:`)) })).filter(m => m.at >= 0).sort((a, b) => a.at - b.at);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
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
  const lesson = lessonFixture();
  const spec = stageSpecFor(lesson.lessonType, 45)!;
  stream.mockResolvedValue(JSON.stringify(contractAnswer(spec.names, spec.minutes)));
  const result = await generatePlan(1);
  expect(stream).toHaveBeenCalledTimes(1);
  expect(gateway).toHaveBeenCalledWith('openai/gpt-6-luna', undefined);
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
it('passes the selected GigaChat model to the gateway without requiring the Luna key', async () => {
  const lesson = lessonFixture();
  const spec = stageSpecFor(lesson.lessonType, 45)!;
  stream.mockResolvedValue(JSON.stringify(contractAnswer(spec.names, spec.minutes)));
  await generatePlan(1, 'Математика', '6 класс', 45, undefined, 'GigaChat/GigaChat-4-708B-A41');
  expect(gateway).toHaveBeenCalledWith('GigaChat/GigaChat-4-708B-A41', undefined);
});
it('marks changed catalog parameters as adaptation and passes the wishes', async () => {
  const spec = stageSpecFor(lessonFixture().lessonType, 60)!;
  stream.mockResolvedValue(JSON.stringify(contractAnswer(spec.names, spec.minutes)));
  await generatePlan(1, 'Математика', '6 класс', 60, 'Больше работы в парах');
  expect(sent()).toMatchObject({ operation: 'adapt', durationMinutes: 60, additionalPrompt: 'Больше работы в парах' });
});
it('asks for a correction when the answer has fields outside the contract', async () => {
  const spec = stageSpecFor(lessonFixture().lessonType, 45)!;
  const good = contractAnswer(spec.names, spec.minutes);
  stream.mockResolvedValueOnce(JSON.stringify({ ...good, homework: 'Решить задачи' })).mockResolvedValueOnce(JSON.stringify(good));
  await generatePlan(1);
  expect(stream).toHaveBeenCalledTimes(2);
  expect(sent(1).correction).toContain('Лишние поля');
});
it('rejects an answer whose stage minutes do not total the chosen duration', async () => {
  const spec = stageSpecFor(lessonFixture().lessonType, 45)!;
  stream.mockResolvedValue(JSON.stringify(contractAnswer(spec.names, spec.minutes.map((m, i) => i === 0 ? m + 1 : m))));
  await expect(generatePlan(1)).rejects.toThrow('Не удалось проверить готовый план');
});
it('adapts a reference lesson to a type the teacher chose instead of the reference one', async () => {
  const lesson = lessonFixture();
  const spec = stageSpecFor('Контроль и оценивание результатов', 45)!;
  stream.mockResolvedValue(JSON.stringify(contractAnswer(spec.names, spec.minutes)));
  const basePlan = { title: lesson.lessonTopic, subject: 'Математика', grade: '6 класс', lessonType: 'Изучение нового', durationMinutes: 45, goal: 'Цель', keyConcepts: [], newConcepts: [], educationalResults: [], objectives: [], stages: [] };
  const result = await generatePlan(1, 'Математика', '6 класс', 45, undefined, 'openai/gpt-6-luna', { lessonType: 'Контроль и оценивание результатов', basePlan });
  const input = sent();
  expect(input).toMatchObject({ operation: 'adapt', lessonType: 'Контроль и оценивание', basePlan: { title: lesson.lessonTopic } });
  expect(input.reference.lessonType).toBe('Изучение нового');
  expect(input.service.requiredStages.names).toHaveLength(5);
  expect(result.lessonStages).toHaveLength(5);
  expect(result.lesson.lessonType).toBe('Контроль и оценивание результатов');
});
it('does not send a base plan when nothing in the reference lesson was changed', async () => {
  const lesson = lessonFixture();
  const spec = stageSpecFor(lesson.lessonType, 45)!;
  stream.mockResolvedValue(JSON.stringify(contractAnswer(spec.names, spec.minutes)));
  await generatePlan(1, 'Математика', '6 класс', 45, undefined, 'openai/gpt-6-luna', { lessonType: lesson.lessonType, basePlan: { title: 'x', subject: 'x', grade: 'x', lessonType: 'Изучение нового', durationMinutes: 45, goal: '', keyConcepts: [], newConcepts: [], educationalResults: [], objectives: [], stages: [] } });
  expect(sent()).toMatchObject({ operation: 'generate_from_reference', basePlan: null });
});
it('adapts the teacher\'s plan when its duration differs from the requested one, even at 45 minutes', async () => {
  const lesson = lessonFixture();
  const spec = stageSpecFor(lesson.lessonType, 45)!;
  stream.mockResolvedValue(JSON.stringify(contractAnswer(spec.names, spec.minutes)));
  await generatePlan(1, 'Математика', '6 класс', 45, undefined, 'openai/gpt-6-luna', { basePlan: { title: lesson.lessonTopic, subject: 'Математика', grade: '6 класс', lessonType: 'Изучение нового', durationMinutes: 60, goal: '', keyConcepts: [], newConcepts: [], educationalResults: [], objectives: [], stages: [] } });
  expect(sent()).toMatchObject({ operation: 'adapt', durationMinutes: 45, basePlan: { durationMinutes: 60 } });
});
it('passes the reference row fields the prompt names, with the lesson tasks as objectives', async () => {
  const lesson = lessonFixture();
  const spec = stageSpecFor(lesson.lessonType, 45)!;
  stream.mockResolvedValue(JSON.stringify(contractAnswer(spec.names, spec.minutes)));
  await generatePlan(1);
  const { reference, message } = sent();
  expect(reference).toMatchObject({ number: 1, topic: lesson.lessonTopic, lessonType: 'Изучение нового', lessonGoal: lesson.goal, keyConcepts: lesson.keyConcepts, newConcepts: lesson.newConcepts, educationalResults: lesson.plannedResults });
  expect(reference.objectives.length).toBeGreaterThan(0);
  expect(lesson.additionalContext).toContain(reference.objectives[0]);
  expect(message).toContain('\n\nИсходный план урока:\nне передано');
});
it('passes the similar reference row for a teacher\'s own topic in a subject with a programme', async () => {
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
  const spec = stageSpecFor(lessonFixture().lessonType, 45)!;
  stream.mockResolvedValue(JSON.stringify(contractAnswer(spec.names, spec.minutes)));
  await generatePlan(1, 'Математика', '6 класс', 45, 'Работа в парах', 'openai/gpt-6-luna', { attachmentText: 'Задание из файла' });
  expect(sent()).toMatchObject({ operation: 'adapt', additionalPrompt: 'Работа в парах', attachmentText: 'Задание из файла' });
  stream.mockClear();
  const learning = stageSpecFor('Изучение и освоение нового', 45)!;
  stream.mockResolvedValue(JSON.stringify(contractAnswer(learning.names, learning.minutes)));
  await generateFreePlan({ subject: 'Астрономия', grade: '10 класс', topic: 'Фазы Луны', attachmentText: 'Текст файла' });
  expect(sent()).toMatchObject({ operation: 'generate', attachmentText: 'Текст файла', additionalPrompt: null });
});

it('adds the attachment note only when a file is attached', async () => {
  const spec = stageSpecFor(lessonFixture().lessonType, 45)!;
  stream.mockResolvedValue(JSON.stringify(contractAnswer(spec.names, spec.minutes)));
  await generatePlan(1);
  expect(sent().message).not.toContain(ATTACHMENT_NOTE);
  await generatePlan(1, 'Математика', '6 класс', 45, undefined, 'openai/gpt-6-luna', { attachmentText: 'Задание из файла' });
  expect(sent(1).message).toContain(ATTACHMENT_NOTE);
});
it('regenerates only the lesson flow from the current plan and the teacher\'s request', async () => {
  const lesson = lessonFixture();
  const spec = stageSpecFor(lesson.lessonType, 45)!;
  const answer = contractAnswer(spec.names, spec.minutes);
  const basePlan = { title: lesson.lessonTopic, subject: 'Математика', grade: '6 класс', lessonType: 'Изучение нового', durationMinutes: 45, goal: 'Цель учителя', keyConcepts: ['понятие учителя'], newConcepts: ['новое понятие учителя'], educationalResults: ['Результат учителя'], objectives: ['Задача учителя'], stages: answer.stages };
  stream.mockResolvedValueOnce(JSON.stringify(answer)).mockResolvedValueOnce(JSON.stringify({ stages: answer.stages.map(s => ({ ...s, teacherActivity: 'Новый сценарий.' })) }));
  const result = await generatePlan(1, 'Математика', '6 класс', 45, undefined, 'openai/gpt-6-luna', { basePlan, regenerate: { request: 'Добавь работу в парах' } });
  // A full plan instead of the stages is sent back for correction.
  expect(stream).toHaveBeenCalledTimes(2);
  expect(stream.mock.calls[0]?.[0]).toBe(REGENERATION_SYSTEM_PROMPT);
  expect(JSON.parse(String(stream.mock.calls[0]?.[1]))).toEqual({ basePlan, additionalPrompt: 'Добавь работу в парах' });
  expect(String(stream.mock.calls[1]?.[1])).toContain('Замечания проверки');
  expect(result.lessonStages).toHaveLength(8);
  expect(result.lessonStages[0]?.content).toContain('Новый сценарий.');
  expect(result.goal.content).toContain('Цель учителя');
  expect(result.keyConcepts.table).toContain('| понятие учителя | новое понятие учителя |');
});

 it('regenerates with the current plan type and duration, allowing redistributed positive minutes', async () => {
  const spec = stageSpecFor('Контроль и оценивание результатов', 60)!;
  const answer = contractAnswer(spec.names, spec.minutes);
  const basePlan = { title: 'Тема учителя', subject: 'Математика', grade: '6 класс', lessonType: 'Контроль и оценивание', durationMinutes: 60, ...answer };
  const stages = answer.stages.map((stage, i) => ({ ...stage, durationMinutes: stage.durationMinutes + (i === 0 ? 1 : i === 1 ? -1 : 0) }));
  stream.mockResolvedValue(JSON.stringify({ stages }));
  const result = await generatePlan(1, 'Математика', '6 класс', 45, 'Старые пожелания', 'GigaChat/GigaChat-4-708B-A41', { basePlan, regenerate: {} });
  expect(stream).toHaveBeenCalledTimes(1);
  expect(gateway).toHaveBeenCalledWith('GigaChat/GigaChat-4-708B-A41', undefined);
  expect(JSON.parse(String(stream.mock.calls[0]?.[1]))).toEqual({ basePlan, additionalPrompt: 'Новый вариант без конкретных замечаний.' });
  expect(result.lesson).toMatchObject({ title: 'Тема учителя', durationMinutes: 60, lessonType: 'Контроль и оценивание результатов' });
  expect(result.lessonStages.map(stage => stage.durationMinutes)).toEqual(stages.map(stage => stage.durationMinutes));
});

it('uses the dedicated prompt for free-topic regeneration and corrects an invalid time total', async () => {
  const spec = stageSpecFor('Изучение и освоение нового', 45)!;
  const answer = contractAnswer(spec.names, spec.minutes);
  const basePlan = { title: 'Фазы Луны', subject: 'Астрономия', grade: '10 класс', lessonType: 'Изучение нового', durationMinutes: 45, ...answer };
  stream.mockResolvedValueOnce(JSON.stringify({ stages: answer.stages.map((stage, i) => ({ ...stage, durationMinutes: stage.durationMinutes + (i === 0 ? 1 : 0) })) })).mockResolvedValueOnce(JSON.stringify({ stages: answer.stages }));
  const result = await generateFreePlan({ subject: 'Астрономия', grade: '10 класс', topic: 'Старая тема', basePlan, regenerate: { request: 'Больше самостоятельной работы' } });
  expect(stream).toHaveBeenCalledTimes(2);
  expect(stream.mock.calls[1]?.[0]).toBe(REGENERATION_SYSTEM_PROMPT);
  expect(String(stream.mock.calls[1]?.[1])).toContain('Сумма времени этапов должна быть ровно 45 минут');
  expect(result.lesson.title).toBe(basePlan.title);
});
