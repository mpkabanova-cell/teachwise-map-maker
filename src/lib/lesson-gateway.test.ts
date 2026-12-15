import { afterEach, expect, it, vi } from 'vitest';
import { createLessonGateway } from './lesson-gateway.server';

afterEach(() => vi.unstubAllGlobals());

it('requests GPT-6 Luna and reads streamed content', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(
    'data: {"choices":[{"delta":{"content":"готовый план"}}]}\n\ndata: [DONE]\n\n',
    { headers: { 'Content-Type': 'text/event-stream' } },
  ));
  vi.stubGlobal('fetch', fetchMock);

  const text = await createLessonGateway('test-key').stream('system', 'lesson');
  const request = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
  expect(request).toBeDefined();
  const payload = JSON.parse(String(request?.body));
  expect(payload.model).toBe('openai/gpt-6-luna');
  expect(payload.stream).toBe(true);
  expect(payload.messages).toEqual([
    { role: 'system', content: 'system' },
    { role: 'user', content: 'lesson' },
  ]);
  expect(text).toBe('готовый план');
});

it('answers from the reserve GigaChat model when the main model fails', async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response('{"error":{"message":"unavailable"}}', { status: 503 }))
    .mockResolvedValueOnce(new Response('data: {"choices":[{"delta":{"content":"резервный план"}}]}\n\ndata: [DONE]\n\n'));
  vi.stubGlobal('fetch', fetchMock);
  const fallback = { url: 'https://fallback.test/chat/completions', model: 'GigaChat/GigaChat-3-Pro', headers: { Authorization: 'Bearer x' }, usage: false };
  const text = await createLessonGateway('test-key', fallback).stream('system', 'lesson');
  expect(text).toBe('резервный план');
  expect(fetchMock.mock.calls[1]?.[0]).toBe(fallback.url);
  expect(JSON.parse(String((fetchMock.mock.calls[1]?.[1] as RequestInit).body)).model).toBe('GigaChat/GigaChat-3-Pro');
});
it('reports the main model failure when no reserve model is connected', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"error":{"message":"unavailable"}}', { status: 503 })));
  await expect(createLessonGateway('test-key', null).stream('system', 'lesson')).rejects.toThrow('unavailable');
});
it('records the request body and the raw answer of every model call without the keys', async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response('{"error":{"message":"unavailable"}}', { status: 503 }))
    .mockResolvedValueOnce(new Response('data: {"choices":[{"delta":{"content":"{\\"goal\\":1}"}}]}\n\ndata: [DONE]\n\n'));
  vi.stubGlobal('fetch', fetchMock);
  const fallback = { url: 'https://fallback.test/chat/completions', model: 'GigaChat/GigaChat-3-Pro', headers: { Authorization: 'Bearer secret-fallback' }, usage: false };
  const trace: import('./generation-api').ModelExchange[] = [];
  await createLessonGateway('secret-main', fallback, trace).stream('system', 'lesson');
  expect(trace).toHaveLength(2);
  expect(trace[0]).toMatchObject({ model: 'openai/gpt-6-luna', response: null, error: 'unavailable' });
  expect(trace[1]).toMatchObject({ model: 'GigaChat/GigaChat-3-Pro', response: '{"goal":1}' });
  expect((trace[1]?.request as { messages: unknown }).messages).toEqual([{ role: 'system', content: 'system' }, { role: 'user', content: 'lesson' }]);
  expect(JSON.stringify(trace)).not.toContain('secret');
});
