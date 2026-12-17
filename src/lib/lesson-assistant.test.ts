import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AssistantInput } from './assistant-contract';
import { askLessonAssistant } from './lesson-assistant.server';

beforeEach(() => { vi.stubEnv('CLOUD_RU_API_KEY', 'secret'); vi.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

const streamed = (text: string) => new Response(`data: {"choices":[{"delta":{"content":${JSON.stringify(text)}}}]}\n\ndata: [DONE]\n\n`);
const stage = (id: string, durationMinutes: number) => ({ id, title: `Этап ${id}`, durationMinutes, goal: 'Цель', teacherActivity: 'Учитель', studentActivity: 'Ученики', result: 'Результат', materials: [] });
const plan = { title: 'Проценты', subject: 'Математика', grade: '6 класс', lessonType: 'Изучение нового', durationMinutes: 45, goal: 'Научиться', keyConcepts: [], newConcepts: [], educationalResults: ['уметь'], objectives: ['ввести'], stages: [stage('stage-1', 20), stage('stage-2', 25)] };
const input: AssistantInput = { plan, message: 'Упрости задачу', history: [{ role: 'user', content: 'Успеем?' }, { role: 'assistant', content: 'Да.' }], notes: 'Без проектора', selection: { stages: [{ id: 'stage-2', teacherActivity: 'Учитель' }] } };
const bodyOf = (call: unknown[] | undefined) => JSON.parse(String((call?.[1] as RequestInit).body)) as { model: string; response_format: { type: string }; messages: Array<{ role: string; content: string }> };

it('sends the prompt, the dialogue, the whole plan, the first wishes and the selection to Luna with a response schema', async () => {
  const fetchMock = vi.fn().mockResolvedValue(streamed('{"answer":"Готово","plan":null}'));
  vi.stubGlobal('fetch', fetchMock);
  expect(await askLessonAssistant(input)).toEqual({ answer: 'Готово', plan: null });
  const body = bodyOf(fetchMock.mock.calls[0]);
  expect(body.model).toBe('openai/gpt-6-luna');
  expect(body.response_format.type).toBe('json_schema');
  expect(body.messages.map(m => m.role)).toEqual(['system', 'user', 'assistant', 'user']);
  expect(body.messages[0]?.content).toContain('Ты — профессиональный ИИ-помощник школьного учителя');
  const last = body.messages.at(-1)?.content ?? '';
  expect(last).toContain(JSON.stringify(plan));
  expect(last).toContain('Без проектора');
  expect(last).toContain('{"selection":{"stages":[{"id":"stage-2","teacherActivity":"Учитель"}]}}');
  expect(last).toContain('Упрости задачу');
});

it('falls back to GigaChat-3-Pro only when Luna fails', async () => {
  const fetchMock = vi.fn().mockImplementation(async (_url: string, init: RequestInit) => JSON.parse(String(init.body)).model === 'openai/gpt-6-luna'
    ? new Response('{"error":{"message":"down"}}', { status: 500 }) : streamed('{"answer":"Ответ запасной модели","plan":null}'));
  vi.stubGlobal('fetch', fetchMock);
  expect((await askLessonAssistant(input)).answer).toBe('Ответ запасной модели');
  expect(fetchMock.mock.calls.map(call => bodyOf(call).model)).toEqual(['openai/gpt-6-luna', 'GigaChat/GigaChat-3-Pro']);
});

it('asks the same model once more when the edited plan breaks the lesson duration', async () => {
  const bad = JSON.stringify({ answer: 'Удалил', plan: { ...plan, stages: [stage('stage-1', 20)] } });
  const good = JSON.stringify({ answer: 'Удалил и добавил время', plan: { ...plan, stages: [stage('stage-1', 45)] } });
  const fetchMock = vi.fn().mockResolvedValueOnce(streamed(bad)).mockResolvedValueOnce(streamed(good));
  vi.stubGlobal('fetch', fetchMock);
  const result = await askLessonAssistant(input);
  expect(result.plan?.stages).toHaveLength(1);
  expect(bodyOf(fetchMock.mock.calls[1]).messages.at(-1)?.content).toContain('ровно 45');
});
