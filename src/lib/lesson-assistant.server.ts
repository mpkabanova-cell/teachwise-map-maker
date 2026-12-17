import { ASSISTANT_MODELS, ASSISTANT_RESPONSE_FORMAT, parseAssistantAnswer, type AssistantInput, type AssistantModel, type AssistantResult } from './assistant-contract';
import { ASSISTANT_SYSTEM_PROMPT } from './assistant-prompt.server';
import type { ModelExchange } from './generation-api';
import { createLessonGateway, type ChatMessage } from './lesson-gateway.server';

export const ASSISTANT_LABELS = { plan: 'Актуальный план урока (JSON)', notes: 'Дополнительные пожелания учителя при первоначальной генерации', materials: 'Дополнительные материалы первоначальной генерации', selection: 'Выделенные фрагменты плана (selection)', message: 'Новая реплика пользователя', correction: 'Замечания проверки' } as const;
const ABSENT = 'не передано';

/** The service's own technical addition to the uploaded prompt; the methodology itself is never altered. */
const SERVICE_NOTE = 'Технический контракт сервиса. В JSON плана этого сервиса общая продолжительность урока записана в поле durationMinutes верхнего уровня; идентификаторы этапов — в поле id каждого этапа, новому этапу присвой новый уникальный id. Поля title, subject, grade, lessonType и durationMinutes верхнего уровня возвращай без изменений. Данные обращения приходят в последнем сообщении пользователя по шаблону сервиса; значение «не передано» означает, что параметра нет. Если переданы «Замечания проверки», исправь перечисленные ошибки и верни ответ целиком.';
export const assistantSystemPrompt = () => `${ASSISTANT_SYSTEM_PROMPT}\n\n${SERVICE_NOTE}`;

/** The last user message: everything section 2 of the prompt lists, the dialogue history goes as earlier chat turns. */
export function buildAssistantMessage(input: AssistantInput): string {
  const L = ASSISTANT_LABELS;
  return [
    `${L.plan}:\n${JSON.stringify(input.plan)}`,
    `${L.notes}:\n${input.notes?.trim() || ABSENT}`,
    // Attached files are never stored with a lesson, so there is nothing to pass here yet.
    `${L.materials}:\n${ABSENT}`,
    ...(input.selection ? [`${L.selection}:\n${JSON.stringify({ selection: input.selection })}`] : []),
    `${L.message}:\n${input.message.trim()}`,
  ].join('\n\n');
}

const cleanJson = (raw: string) => raw.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '');

async function exchange(model: AssistantModel, input: AssistantInput, trace?: ModelExchange[]): Promise<AssistantResult> {
  const gateway = createLessonGateway(model, trace);
  const messages: ChatMessage[] = [{ role: 'system', content: assistantSystemPrompt() }, ...(input.history ?? []), { role: 'user', content: buildAssistantMessage(input) }];
  for (let attempt = 0; attempt < 2; attempt++) {
    const raw = await gateway.chat(messages, { response_format: ASSISTANT_RESPONSE_FORMAT });
    let value: unknown;
    let errors: string[];
    try {
      value = JSON.parse(cleanJson(raw));
      const parsed = parseAssistantAnswer(value, input.plan);
      if (parsed.result) return parsed.result;
      errors = parsed.errors;
    } catch { errors = ['Ответ не был корректным JSON или оборвался. Верни один законченный JSON-объект с полями answer и plan']; }
    console.warn('Assistant answer rejected', model, attempt, errors);
    messages.push({ role: 'assistant', content: raw }, { role: 'user', content: `${ASSISTANT_LABELS.correction}:\n${errors.join('; ')}. Повтори ответ на последнюю реплику пользователя целиком.` });
  }
  throw new Error('Не удалось проверить ответ помощника');
}

/** Asks the main model; the fallback answers only when the main one fails or its answer cannot be checked. */
export async function askLessonAssistant(input: AssistantInput, trace?: ModelExchange[]): Promise<AssistantResult> {
  let failure: unknown;
  for (const model of ASSISTANT_MODELS) {
    try { return await exchange(model, input, trace); }
    catch (error) { failure = error; console.warn('Assistant model failed', model, String(error)); }
  }
  throw failure instanceof Error ? failure : new Error('Помощник недоступен');
}
