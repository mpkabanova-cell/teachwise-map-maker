import { afterEach, expect, it, vi } from 'vitest';
import { createLessonGateway } from './lesson-gateway.server';

afterEach(() => vi.unstubAllGlobals());

it('requests GPT-5.6 Luna and reads streamed content', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(
    'data: {"choices":[{"delta":{"content":"готовый план"}}]}\n\ndata: [DONE]\n\n',
    { headers: { 'Content-Type': 'text/event-stream' } },
  ));
  vi.stubGlobal('fetch', fetchMock);

  const text = await createLessonGateway('test-key').stream('system', 'lesson');
  const request = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
  expect(request).toBeDefined();
  const payload = JSON.parse(String(request?.body));
  expect(payload.model).toBe('openai/gpt-5.6-luna');
  expect(payload.stream).toBe(true);
  expect(payload.messages).toEqual([
    { role: 'system', content: 'system' },
    { role: 'user', content: 'lesson' },
  ]);
  expect(text).toBe('готовый план');
});