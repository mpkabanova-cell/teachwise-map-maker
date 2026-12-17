import type { Plan } from './lesson-plan';

import type { PlanJson } from './plan-contract';
import type { GenerationModel } from './generation-models';
import type { AssistantInput, AssistantResult } from './assistant-contract';
export type ReferenceGenerationInput = { subject: string; grade: string; lessonNumber: number; model: GenerationModel; /** A type chosen instead of the reference one. */ lessonType?: string | undefined; /** The teacher's current plan, sent only when it is adapted. */ basePlan?: PlanJson | undefined; /** Text of the attached material, sent with this request only. */ attachmentText?: string | undefined; /** Regenerate only «Ход урока» of `basePlan`, optionally by the teacher's request. */ regenerate?: { request?: string | undefined } | undefined; notes?: string | undefined; durationMinutes?: number | undefined };
export type FreeGenerationInput = { subject: string; grade: string; topic: string; model: GenerationModel; basePlan?: PlanJson | undefined; regenerate?: { request?: string | undefined } | undefined; attachmentText?: string | undefined; lessonType?: string | undefined; goal?: string | undefined; notes?: string | undefined; durationMinutes?: number | undefined };
export type GenerationInput = ReferenceGenerationInput | FreeGenerationInput;

/** One request to the model and its raw answer, shown in the prototype's «Обмен с моделью» drawer. */
export type ModelExchange = { model: string; request: unknown; response: string | null; error?: string };
type GenerationMessage = { plan?: Plan; error?: string; trace?: ModelExchange[] };

/** Reads a same-origin NDJSON response of the service; heartbeat comment frames carry no data. */
async function readFrames<T>(url: string, input: unknown, onMessage: (message: T) => void): Promise<void> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
    body: JSON.stringify(input),
  });
  if (!response.ok) throw new Error('Сервис генерации временно недоступен');
  if (!response.body) throw new Error('Пустой ответ сервиса генерации');

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const handleFrame = (frame: string) => {
    const payload = frame.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trim()).join('\n');
    if (payload) onMessage(JSON.parse(payload) as T);
  };
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
      let boundary: number;
      while ((boundary = buffer.indexOf('\n\n')) >= 0) {
        handleFrame(buffer.slice(0, boundary));
        buffer = buffer.slice(boundary + 2);
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) handleFrame(buffer);
  } finally {
    reader.releaseLock();
  }
}

export async function requestLessonPlan(input: GenerationInput, onTrace?: (trace: ModelExchange[]) => void): Promise<Plan> {
  let plan: Plan | undefined;
  await readFrames<GenerationMessage>('/api/lesson-plan', input, message => {
    if (message.trace) onTrace?.(message.trace);
    if (message.error) throw new Error(message.error);
    if (message.plan) plan = message.plan;
  });
  if (!plan) throw new Error('Сервис не вернул готовый план');
  return plan;
}

/** One turn of the lesson assistant: its chat answer and, when it edited the lesson, the whole updated plan. */
export async function requestAssistant(input: AssistantInput, onTrace?: (trace: ModelExchange[]) => void): Promise<AssistantResult> {
  let result: AssistantResult | undefined;
  await readFrames<{ assistant?: AssistantResult; error?: string; trace?: ModelExchange[] }>('/api/lesson-assistant', input, message => {
    if (message.trace) onTrace?.(message.trace);
    if (message.error) throw new Error(message.error);
    if (message.assistant) result = message.assistant;
  });
  if (!result) throw new Error('Помощник не вернул ответ');
  return result;
}
