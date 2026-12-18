import { z } from 'zod';
import type { Plan } from './lesson-plan';

/** Section 9 of the current methodology: the only shape the model may return. */
const text = z.string().trim().min(1);
const stageJson = { title: z.string().max(300), durationMinutes: z.number().int().positive().max(120), goal: z.string().max(4000), teacherActivity: z.string().max(40000), studentActivity: z.string().max(20000), result: z.string().max(4000), materials: z.array(z.string().max(1000)).max(40) };
/** The plan JSON the service produces (export) and accepts back as `basePlan` for adaptation. */
export const planJsonSchema = z.object({
  title: z.string().max(400), subject: z.string().max(80), grade: z.string().max(40), lessonType: z.string().max(80), durationMinutes: z.number().int().positive().max(120),
  goal: z.string().max(4000), keyConcepts: z.array(z.string().max(1000)).max(60), newConcepts: z.array(z.string().max(1000)).max(60), educationalResults: z.array(z.string().max(2000)).max(60), objectives: z.array(z.string().max(2000)).max(60),
  stages: z.array(z.object(stageJson)).max(20),
});
export type PlanJson = z.infer<typeof planJsonSchema>;
const modelStage = z.object({ title: text, durationMinutes: z.number().int().positive(), goal: text, teacherActivity: text, studentActivity: text, result: text, materials: z.array(z.string()) }).strict();
export const modelPlanSchema = z.object({
  goal: text,
  objectives: z.array(text).min(1),
  educationalResults: z.array(text).min(1),
  keyConcepts: z.array(z.string()),
  newConcepts: z.array(z.string()),
  stages: z.array(modelStage).min(1),
}).strict();
export type ModelPlan = z.infer<typeof modelPlanSchema>;
export type PlanMeta = Plan['lesson'];

const conceptKey = (value: string) => value.trim().toLocaleLowerCase('ru');
/** Returns the checked contract object, or messages the model can act on in a correction request. */
export function parseModelPlan(value: unknown): { plan: ModelPlan; errors: [] } | { plan: undefined; errors: string[] } {
  const parsed = modelPlanSchema.safeParse(value);
  if (parsed.success) {
    // Prompt of 18.12: newConcepts are a subset of keyConcepts; a new concept the model left out of keyConcepts is added there.
    const key = new Set(parsed.data.keyConcepts.map(conceptKey));
    const missing = parsed.data.newConcepts.filter(c => conceptKey(c) && !key.has(conceptKey(c)));
    return { plan: missing.length ? { ...parsed.data, keyConcepts: [...parsed.data.keyConcepts, ...missing] } : parsed.data, errors: [] };
  }
  const errors = parsed.error.issues.map(issue => {
    const path = issue.path.join('.') || 'объект';
    if (issue.code === 'unrecognized_keys') return `Лишние поля в ${path}: ${issue.keys.join(', ')}`;
    if (issue.code === 'invalid_type' && issue.received === 'undefined') return `Нет обязательного поля ${path}`;
    return `Неверное значение поля ${path}`;
  });
  return { plan: undefined, errors: [...new Set(errors)].slice(0, 12) };
}

const stagesOnlySchema = z.object({ stages: z.array(modelStage).min(1) }).strict();
/** Regeneration answer: only the stages come back, the other blocks stay as the teacher has them. */
export function parseModelStages(value: unknown, current: PlanJson): { plan: ModelPlan; errors: [] } | { plan: undefined; errors: string[] } {
  const parsed = stagesOnlySchema.safeParse(value);
  if (!parsed.success) return { plan: undefined, errors: ['Ответ должен быть объектом только с полем stages по схеме этапа'] };
  return { plan: { goal: current.goal || '—', objectives: current.objectives.length ? current.objectives : ['—'], keyConcepts: current.keyConcepts, newConcepts: current.newConcepts, educationalResults: current.educationalResults.length ? current.educationalResults : ['—'], stages: parsed.data.stages }, errors: [] };
}

const FIELD_LABEL = /\*\*(?:Цель этапа|Деятельность учителя|Деятельность учащихся|Материалы|Результат этапа):?\*\*:?/gi;
/** Model strings must not carry the editor's field labels or the markup quirks the editor cannot render. */
const clean = (value: string) => value.replace(/\r\n/g, '\n').replace(FIELD_LABEL, '').replace(/^ {2,}(?=\d+\.\s|\*\*)/gm, '').replace(/²/g, '^2').replace(/³/g, '^3').trim();
const oneLine = (value: string) => clean(value).replace(/\s*\n\s*/g, ' ');
const cell = (value: string) => oneLine(value).replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').replace(/\|/g, '/').replace(/;\s*/g, ', ');
const unique = (items: string[]) => [...new Set(items.map(cell).filter(Boolean))];

/** Maps the model's contract object onto the stored Markdown plan; the service supplies every lesson constant. */
export function modelPlanToPlan(model: ModelPlan, meta: PlanMeta): Plan {
  return {
    lesson: { ...meta },
    goal: { content: `## Цель урока\n\n${oneLine(model.goal)}` },
    objectives: { content: `## Задачи урока\n\n${unique(model.objectives).map(item => `- ${item}`).join('\n')}` },
    plannedResults: { title: '## Планируемые результаты', table: `| Группа результатов | Содержание |\n|---|---|\n| Предметные | ${unique(model.educationalResults).join('; ')} |` },
    keyConcepts: { title: '## Понятия урока', table: `| Ключевые понятия | Новые понятия |\n|---|---|\n| ${unique(model.keyConcepts).join('; ') || '—'} | ${unique(model.newConcepts).join('; ') || '—'} |` },
    prerequisites: { title: '## Опорные знания и умения', content: '' },
    lessonStages: model.stages.map((stage, i) => {
      const materials = stage.materials.map(oneLine).filter(Boolean);
      return {
        id: `stage-${i + 1}`,
        durationMinutes: stage.durationMinutes,
        content: [
          `### ${i + 1}. ${oneLine(stage.title).replace(/^\d+[.)]\s*/, '')}`,
          `**Цель этапа:** ${oneLine(stage.goal)}`,
          `**Деятельность учителя**\n\n${clean(stage.teacherActivity)}`,
          `**Деятельность учащихся**\n\n${clean(stage.studentActivity)}`,
          `**Результат этапа:** ${oneLine(stage.result)}`,
          `**Материалы:**\n\n${materials.length ? materials.map(m => `- ${m}`).join('\n') : '—'}`,
        ].join('\n\n'),
      };
    }),
    lessonContent: { title: '## Содержание урока', content: 'Содержание распределено по этапам урока.' },
    homework: { content: '' },
  };
}
