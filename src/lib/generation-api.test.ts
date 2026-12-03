import { afterEach, expect, it, vi } from 'vitest';
import { requestLessonPlan } from './generation-api';
import type { Plan } from './lesson-plan';

afterEach(() => vi.unstubAllGlobals());

it('ignores heartbeat frames and returns the completed plan', async () => {
  const plan = { lesson: { number: 63 } } as Plan;
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(`: connected\n\n: waiting\n\ndata: ${JSON.stringify({ plan })}\n\n`)));
  await expect(requestLessonPlan({ subject: 'Математика', grade: '6 класс', lessonNumber: 63 })).resolves.toEqual(plan);
});

it('surfaces the safe generation error', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('data: {"error":"Не удалось сформировать план. Попробуйте ещё раз."}\n\n')));
  await expect(requestLessonPlan({ subject: 'Математика', grade: '6 класс', lessonNumber: 63 })).rejects.toThrow('Не удалось сформировать план');
});
