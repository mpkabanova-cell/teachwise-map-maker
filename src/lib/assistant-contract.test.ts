import { expect, it } from 'vitest';
import { parseAssistantAnswer, type AssistantPlan } from './assistant-contract';

const stage = (id: string, durationMinutes: number) => ({ id, title: `Этап ${id}`, durationMinutes, goal: 'Цель', teacherActivity: 'Учитель', studentActivity: 'Ученики', result: 'Результат', materials: [] });
const current: AssistantPlan = { title: 'Проценты', subject: 'Математика', grade: '6 класс', lessonType: 'Изучение нового', durationMinutes: 45, goal: 'Научиться', keyConcepts: ['процент'], newConcepts: [], educationalResults: ['находить процент'], objectives: ['ввести'], stages: [stage('stage-1', 20), stage('stage-2', 25)] };

it('keeps the plan untouched when the assistant only answers', () => {
  expect(parseAssistantAnswer({ answer: 'Да, успеют.', plan: null }, current).result).toEqual({ answer: 'Да, успеют.', plan: null });
});

it('rejects an edited plan whose stage minutes do not total the lesson duration', () => {
  const parsed = parseAssistantAnswer({ answer: 'Удалил этап.', plan: { ...current, stages: [stage('stage-1', 20)] } }, current);
  expect(parsed.result).toBeUndefined();
  expect(parsed.errors.join(' ')).toContain('ровно 45');
});

it('accepts a full edited plan and never lets topic, subject, class, type or duration change', () => {
  const parsed = parseAssistantAnswer({ answer: 'Перераспределил время.', plan: { ...current, title: 'Другая тема', durationMinutes: 40, stages: [stage('stage-1', 15), stage('stage-2', 25), { ...stage('', 5), id: undefined }] } }, current);
  expect(parsed.result?.plan).toMatchObject({ title: 'Проценты', durationMinutes: 45 });
  expect(parsed.result?.plan?.stages.map(s => s.id)).toEqual(['stage-1', 'stage-2', 'stage-4']);
});

it('treats a plan returned word for word as no change', () => {
  expect(parseAssistantAnswer({ answer: 'Ничего не менял.', plan: current }, current).result?.plan).toBeNull();
});

it('rejects an answer without the answer text', () => {
  expect(parseAssistantAnswer({ plan: null }, current).result).toBeUndefined();
});
