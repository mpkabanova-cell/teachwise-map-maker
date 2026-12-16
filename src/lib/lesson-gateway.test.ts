import { afterEach, expect, it, vi } from 'vitest';
import { createLessonGateway } from './lesson-gateway.server';

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const streamed = (text: string) => new Response(`data: {"choices":[{"delta":{"content":${JSON.stringify(text)}}}]}\n\ndata: [DONE]\n\n`, { headers: { 'Content-Type': 'text/event-stream' } });

it('requests GPT-6 Luna and reads streamed content', async () => {
  const fetchMock = vi.fn().mockResolvedValue(streamed('готовый план'));
  vi.stubGlobal('fetch', fetchMock);

  const text = await createLessonGateway('test-key').stream('system', 'lesson');
  const request = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
  expect(fetchMock.mock.calls[0]?.[0]).toBe('https://openrouter.ai/api/v1/chat/completions');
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

it('requests the selected GigaChat 4 through the Cloud.ru connection', async () => {
  vi.stubEnv('LOVABLE_API_KEY', 'gateway-key');
  vi.stubEnv('UDC_CLOUD_RU_FOUNDATION_MODELS_API_KEY', 'connection-key');
  const fetchMock = vi.fn().mockResolvedValue(streamed('план GigaChat'));
  vi.stubGlobal('fetch', fetchMock);

  const text = await createLessonGateway('', 'GigaChat/GigaChat-4-708B-A41').stream('system', 'lesson');
  expect(text).toBe('план GigaChat');
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock.mock.calls[0]?.[0]).toBe('https://connector-gateway.lovable.dev/udc_cloud_ru_foundation_models/chat/completions');
  expect(JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit).body)).model).toBe('GigaChat/GigaChat-4-708B-A41');
});

it('does not substitute another model when the selected one fails', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response('{"error":{"message":"unavailable"}}', { status: 503 }));
  vi.stubGlobal('fetch', fetchMock);
  await expect(createLessonGateway('test-key').stream('system', 'lesson')).rejects.toThrow('unavailable');
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('records the selected request body and raw answer without the keys', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(streamed('{"goal":1}')));
  const trace: import('./generation-api').ModelExchange[] = [];
  await createLessonGateway('secret-main', 'openai/gpt-6-luna', trace).stream('system', 'lesson');
  expect(trace).toHaveLength(1);
  expect(trace[0]).toMatchObject({ model: 'openai/gpt-6-luna', response: '{"goal":1}' });
  expect((trace[0]?.request as { messages: unknown }).messages).toEqual([{ role: 'system', content: 'system' }, { role: 'user', content: 'lesson' }]);
  expect(JSON.stringify(trace)).not.toContain('secret');
});
