import { afterEach, expect, it, vi } from 'vitest';
import { requestLessonPlan } from './generation-api';
import type { Plan } from './lesson-plan';

afterEach(() => vi.unstubAllGlobals());

it('ignores heartbeat frames and returns the completed plan', async () => {
  const plan = { lesson: { number: 63 } } as Plan;
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(`: connected\n\n: waiting\n\ndata: ${JSON.stringify({ plan })}\n\n`)));
  await expect(requestLessonPlan({ subject: 'Математика', grade: '6 класс', lessonNumber: 63, model: 'openai/gpt-6-luna' })).resolves.toEqual(plan);
});

it('surfaces the safe generation error', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('data: {"error":"Не удалось сформировать план. Попробуйте ещё раз."}\n\n')));
  await expect(requestLessonPlan({ subject: 'Математика', grade: '6 класс', lessonNumber: 63, model: 'openai/gpt-6-luna' })).rejects.toThrow('Не удалось сформировать план');
});
it('hands the model exchange of the generation to the caller, also when the plan failed', async () => {
  const trace = [{ model: 'm', request: { messages: [] }, response: '{}' }];
  const seen: unknown[] = [];
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(`data: ${JSON.stringify({ error: 'Не удалось сформировать план', trace })}\n\n`)));
  await expect(requestLessonPlan({ subject: 'Математика', grade: '6 класс', lessonNumber: 63, model: 'openai/gpt-6-luna' }, t => seen.push(t))).rejects.toThrow('Не удалось сформировать план');
  expect(seen).toEqual([trace]);
});
