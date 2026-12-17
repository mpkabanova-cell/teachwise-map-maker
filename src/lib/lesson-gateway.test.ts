import { afterEach, expect, it, vi } from 'vitest';
import { createLessonGateway } from './lesson-gateway.server';

import { beforeEach } from 'vitest';

const CLOUD_RU = 'https://connector-gateway.lovable.dev/udc_cloud_ru_foundation_models/chat/completions';
beforeEach(() => { vi.stubEnv('CLOUD_RU_API_KEY', ''); vi.stubEnv('LOVABLE_API_KEY', 'secret-gateway'); vi.stubEnv('UDC_CLOUD_RU_FOUNDATION_MODELS_API_KEY', 'secret-connection'); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const streamed = (text: string) => new Response(`data: {"choices":[{"delta":{"content":${JSON.stringify(text)}}}]}\n\ndata: [DONE]\n\n`, { headers: { 'Content-Type': 'text/event-stream' } });

it('sends the selected Luna to Cloud.ru with the agreed sampling settings and reads streamed content', async () => {
  const fetchMock = vi.fn().mockResolvedValue(streamed('готовый план'));
  vi.stubGlobal('fetch', fetchMock);

  const text = await createLessonGateway().stream('system', 'lesson');
  const request = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
  expect(fetchMock.mock.calls[0]?.[0]).toBe(CLOUD_RU);
  expect(request).toBeDefined();
  const payload = JSON.parse(String(request?.body));
  expect(payload.model).toBe('openai/gpt-6-luna');
  expect(payload.stream).toBe(true);
  expect(payload).toMatchObject({ temperature: 0.5, presence_penalty: 0, top_p: 0.95 });
  expect(payload.messages).toEqual([
    { role: 'system', content: 'system' },
    { role: 'user', content: 'lesson' },
  ]);
  expect(text).toBe('готовый план');
});

it('requests the selected GigaChat 4 through the Cloud.ru connection', async () => {
  const fetchMock = vi.fn().mockResolvedValue(streamed('план GigaChat'));
  vi.stubGlobal('fetch', fetchMock);

  const text = await createLessonGateway('GigaChat/GigaChat-4-708B-A41').stream('system', 'lesson');
  expect(text).toBe('план GigaChat');
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock.mock.calls[0]?.[0]).toBe(CLOUD_RU);
  expect(JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit).body)).model).toBe('GigaChat/GigaChat-4-708B-A41');
});

it('does not substitute another model when the selected one fails', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response('{"error":{"message":"unavailable"}}', { status: 503 }));
  vi.stubGlobal('fetch', fetchMock);
  await expect(createLessonGateway().stream('system', 'lesson')).rejects.toThrow('unavailable');
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('records the selected request body and raw answer without the keys', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(streamed('{"goal":1}')));
  const trace: import('./generation-api').ModelExchange[] = [];
  await createLessonGateway('openai/gpt-6-luna', trace).stream('system', 'lesson');
  expect(trace).toHaveLength(1);
  expect(trace[0]).toMatchObject({ model: 'openai/gpt-6-luna', response: '{"goal":1}' });
  expect((trace[0]?.request as { messages: unknown }).messages).toEqual([{ role: 'system', content: 'system' }, { role: 'user', content: 'lesson' }]);
  expect(JSON.stringify(trace)).not.toContain('secret');
});

it('repeats a dropped connection once with the same model', async () => {
  const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError('error reading a body from connection')).mockResolvedValueOnce(streamed('план'));
  vi.stubGlobal('fetch', fetchMock);
  expect(await createLessonGateway('GigaChat/GigaChat-4-708B-A41').stream('system', 'lesson')).toBe('план');
  expect(fetchMock.mock.calls.map(call => JSON.parse(String((call[1] as RequestInit).body)).model)).toEqual(['GigaChat/GigaChat-4-708B-A41', 'GigaChat/GigaChat-4-708B-A41']);
});

it('calls Cloud.ru directly with the owner\'s key once it is saved, keeping the selected model', async () => {
  vi.stubEnv('CLOUD_RU_API_KEY', 'secret-own');
  const fetchMock = vi.fn().mockResolvedValue(streamed('план'));
  vi.stubGlobal('fetch', fetchMock);
  const trace: import('./generation-api').ModelExchange[] = [];
  await createLessonGateway('GigaChat/GigaChat-4-708B-A41', trace).stream('system', 'lesson');
  expect(fetchMock.mock.calls[0]?.[0]).toBe('https://foundation-models.api.cloud.ru/v1/chat/completions');
  const request = fetchMock.mock.calls[0]?.[1] as RequestInit;
  expect((request.headers as Record<string, string>)['Authorization']).toBe('Bearer secret-own');
  expect(JSON.parse(String(request.body)).model).toBe('GigaChat/GigaChat-4-708B-A41');
  expect(JSON.stringify(trace)).not.toContain('secret');
});
