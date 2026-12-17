import { z } from 'zod';
import { planJsonSchema } from './plan-contract';

/** Models of the assistant spec (section 4.1): the main one answers, the fallback steps in only when the main one fails. */
export const ASSISTANT_MODELS = ['openai/gpt-6-luna', 'GigaChat/GigaChat-3-Pro'] as const;
export type AssistantModel = typeof ASSISTANT_MODELS[number];

const planStage = planJsonSchema.shape.stages.element;
/** The plan JSON the assistant reads and returns: the service plan with stage identifiers. */
export const assistantPlanSchema = planJsonSchema.extend({ stages: z.array(planStage.extend({ id: z.string().trim().min(1).max(80) })).max(20) });
export type AssistantPlan = z.infer<typeof assistantPlanSchema>;
export type AssistantStage = AssistantPlan['stages'][number];

const fragment = z.string().trim().min(1).max(8000);
const fragments = z.array(fragment).min(1).max(20).optional();
/** Selected fragments in the shape of the plan JSON: same field names and nesting, stage ids kept, only the selected text. */
export const assistantSelectionSchema = z.object({
  title: fragment.optional(), goal: fragment.optional(),
  keyConcepts: fragments, newConcepts: fragments, educationalResults: fragments, objectives: fragments,
  stages: z.array(z.object({ id: z.string().min(1).max(80), title: fragment.optional(), goal: fragment.optional(), teacherActivity: fragment.optional(), studentActivity: fragment.optional(), result: fragment.optional(), materials: fragments }).strict()).min(1).max(20).optional(),
}).strict();
export type AssistantSelection = z.infer<typeof assistantSelectionSchema>;

export const assistantMessageSchema = z.object({ role: z.enum(['user', 'assistant']), content: z.string().trim().min(1).max(20000) });
export type AssistantMessage = z.infer<typeof assistantMessageSchema>;
export const ASSISTANT_REQUEST_LIMIT = 4000;
export const ASSISTANT_HISTORY_LIMIT = 30;
export const assistantInputSchema = z.object({
  plan: assistantPlanSchema,
  message: z.string().trim().min(1).max(ASSISTANT_REQUEST_LIMIT),
  history: z.array(assistantMessageSchema).max(ASSISTANT_HISTORY_LIMIT).optional(),
  /** Wishes the teacher gave when the plan was first generated. */
  notes: z.string().trim().max(3000).optional(),
  selection: assistantSelectionSchema.optional(),
});
export type AssistantInput = z.infer<typeof assistantInputSchema>;
/** `plan` is the whole updated plan, or null when the assistant only answered. */
export type AssistantResult = { answer: string; plan: AssistantPlan | null };

const str = { type: 'string' } as const;
const list = { type: 'array', items: str } as const;
const object = (properties: Record<string, unknown>) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
/** Structured Output of the spec: `answer` and either the full plan in the plan's own JSON schema or null. */
export const ASSISTANT_RESPONSE_FORMAT = { type: 'json_schema', json_schema: { name: 'lesson_assistant_answer', strict: true, schema: object({
  answer: str,
  plan: { anyOf: [object({
    title: str, subject: str, grade: str, lessonType: str, durationMinutes: { type: 'integer' }, goal: str, keyConcepts: list, newConcepts: list, educationalResults: list, objectives: list,
    stages: { type: 'array', items: object({ id: str, title: str, durationMinutes: { type: 'integer' }, goal: str, teacherActivity: str, studentActivity: str, result: str, materials: list }) },
  }), { type: 'null' }] },
}) } } as const;

const answerSchema = z.object({ answer: z.string().trim().min(1), plan: z.unknown() });
const modelPlan = planJsonSchema.partial({ title: true, subject: true, grade: true, lessonType: true, durationMinutes: true }).extend({ stages: z.array(planStage.extend({ id: z.string().optional() })).min(1).max(20) });
/** Key order never counts as a difference. */
const canonical = (value: unknown): string => JSON.stringify(value, (_key, item: unknown) => item && typeof item === 'object' && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([x], [y]) => x.localeCompare(y))) : item);
const same = (a: unknown, b: unknown) => canonical(a) === canonical(b);

/** Checks the assistant's answer against the current plan; the lesson's topic, subject, class, type and duration always stay the service's own. */
export function parseAssistantAnswer(value: unknown, current: AssistantPlan): { result: AssistantResult; errors: [] } | { result: undefined; errors: string[] } {
  const answer = answerSchema.safeParse(value);
  if (!answer.success) return { result: undefined, errors: ['Ответ должен быть одним JSON-объектом с полями answer (непустая строка) и plan (полный план или null)'] };
  if (answer.data.plan === null || answer.data.plan === undefined) return { result: { answer: answer.data.answer, plan: null }, errors: [] };
  const parsed = modelPlan.safeParse(answer.data.plan);
  if (!parsed.success) return { result: undefined, errors: [`Поле plan не соответствует структуре актуального плана: ${[...new Set(parsed.error.issues.map(issue => issue.path.join('.') || 'plan'))].slice(0, 8).join(', ')}. Верни полный план в структуре входного плана либо null`] };
  const errors: string[] = [];
  const provided = new Set(parsed.data.stages.map(stage => stage.id?.trim()).filter(Boolean));
  const used = new Set<string>();
  const stages = parsed.data.stages.map((stage, i) => {
    if (!stage.title.trim()) errors.push(`У этапа ${i + 1} нет названия`);
    let id = stage.id?.trim() ?? '';
    if (id && used.has(id)) errors.push(`Идентификатор этапа ${id} повторяется`);
    // A new stage without an identifier gets a free one from the service.
    for (let n = parsed.data.stages.length + 1; !id; n++) if (!provided.has(`stage-${n}`) && !used.has(`stage-${n}`)) id = `stage-${n}`;
    used.add(id);
    return { ...stage, id };
  });
  const total = stages.reduce((sum, stage) => sum + stage.durationMinutes, 0);
  if (total !== current.durationMinutes) errors.push(`Сумма durationMinutes этапов равна ${total}, а должна быть ровно ${current.durationMinutes}`);
  if (errors.length) return { result: undefined, errors };
  const plan: AssistantPlan = { title: current.title, subject: current.subject, grade: current.grade, lessonType: current.lessonType, durationMinutes: current.durationMinutes, goal: parsed.data.goal, keyConcepts: parsed.data.keyConcepts, newConcepts: parsed.data.newConcepts, educationalResults: parsed.data.educationalResults, objectives: parsed.data.objectives, stages };
  // A plan returned word for word is the same as no change.
  return { result: { answer: answer.data.answer, plan: same(plan, current) ? null : plan }, errors: [] };
}
