import { afterEach, expect, it, vi } from 'vitest';
import { generationStreamResponse } from './generation-stream.server';
import type { Plan } from './lesson-plan';

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it('sends a heartbeat while a long generation is still running', async () => {
  vi.useFakeTimers();
  let finish: ((plan: Plan) => void) | undefined;
  const response = generationStreamResponse(() => new Promise<Plan>(resolve => { finish = resolve; }), 10_000);
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  expect(decoder.decode((await reader.read()).value)).toContain(': connected');
  const waiting = reader.read();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(decoder.decode((await waiting).value)).toContain(': waiting');
  const plan = { lesson: { number: 63 } } as Plan;
  finish?.(plan);
  const final = await reader.read();
  expect(decoder.decode(final.value)).toContain('"number":63');
  await reader.read();
});

it('returns a safe error without provider details', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const response = generationStreamResponse(() => Promise.reject(new Error('private provider detail')));
  const text = await response.text();
  expect(text).toContain('Не удалось сформировать план');
  expect(text).not.toContain('private provider detail');
});
