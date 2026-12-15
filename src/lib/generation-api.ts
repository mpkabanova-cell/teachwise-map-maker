import type { Plan } from './lesson-plan';

import type { PlanJson } from './plan-contract';
import type { PromptVersion } from './prompt-versions';
export type { PromptVersion } from './prompt-versions';
export type ReferenceGenerationInput = { subject: string; grade: string; lessonNumber: number; /** A type chosen instead of the reference one. */ lessonType?: string | undefined; /** The teacher's current plan, sent only when it is adapted. */ basePlan?: PlanJson | undefined; /** Text of the attached material, sent with this request only. */ attachmentText?: string | undefined; /** Regenerate only «Ход урока» of `basePlan`, optionally by the teacher's request. */ regenerate?: { request?: string | undefined } | undefined; notes?: string | undefined; durationMinutes?: number | undefined; promptVersion?: PromptVersion | undefined };
export type FreeGenerationInput = { subject: string; grade: string; topic: string; basePlan?: PlanJson | undefined; regenerate?: { request?: string | undefined } | undefined; attachmentText?: string | undefined; lessonType?: string | undefined; goal?: string | undefined; notes?: string | undefined; durationMinutes?: number | undefined; promptVersion?: PromptVersion | undefined };
export type GenerationInput = ReferenceGenerationInput | FreeGenerationInput;

/** One request to the model and its raw answer, shown in the prototype's «Обмен с моделью» drawer. */
export type ModelExchange = { model: string; request: unknown; response: string | null; error?: string };
type GenerationMessage = { plan?: Plan; error?: string; trace?: ModelExchange[] };

/** Reads the same-origin NDJSON response; heartbeat comment frames carry no plan data. */
export async function requestLessonPlan(input: GenerationInput, onTrace?: (trace: ModelExchange[]) => void): Promise<Plan> {
  const response = await fetch('/api/lesson-plan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
    body: JSON.stringify(input),
  });
  if (!response.ok) throw new Error('Сервис генерации временно недоступен');
  if (!response.body) throw new Error('Пустой ответ сервиса генерации');

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let plan: Plan | undefined;
  const handleFrame = (frame: string) => {
    const payload = frame.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trim()).join('\n');
    if (!payload) return;
    const message = JSON.parse(payload) as GenerationMessage;
    if (message.trace) onTrace?.(message.trace);
    if (message.error) throw new Error(message.error);
    if (message.plan) plan = message.plan;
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
  if (!plan) throw new Error('Сервис не вернул готовый план');
  return plan;
}
