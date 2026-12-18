import { loadLessons, lessonPlanId, type Lesson } from './lesson-data';
import { stagesByType, stageSpecFor, validateLessonPlan, DEFAULT_DURATION, type Plan } from './lesson-plan';
import { COMBINED_LESSON_TYPE, lessonTypeLabel, lessonTypeKey } from './lesson-types';
import { modelPlanToPlan, parseModelPlan, parseModelStages, type PlanJson, type PlanMeta } from './plan-contract';
import { buildUserMessage, type LessonRequest } from './lesson-request.server';
import { matchReference } from './reference-matcher';
import { LESSON_PLAN_SYSTEM_PROMPT, METHODICAL_RULES } from './lesson-prompt.server';
import type { ModelExchange } from './generation-api';
import { DEFAULT_GENERATION_MODEL, type GenerationModel } from './generation-models';
import { REGENERATION_SYSTEM_PROMPT } from './regeneration-prompt.server';
import { createLessonGateway } from './lesson-gateway.server';
import { buildLessonContext, checkAgainstContext, makeDigest, preloadLessonContext } from './lesson-context';
import { loadDigests, saveDigest } from './lesson-digests.server';

export function buildSystemPrompt(duration: number = DEFAULT_DURATION) {
  return LESSON_PLAN_SYSTEM_PROMPT + '\n\n' + METHODICAL_RULES + '\nТехнический контракт сервиса: этот урок длится ровно ' + duration + ' минут; сумма stages[i].durationMinutes обязана быть ' + duration + '. Данные запроса приходят в сообщении пользователя по шаблону сервиса; значение «не передано» означает, что параметра нет. Если в служебных параметрах передан requiredStages, используй точные названия, порядок и минуты его этапов. Каждую формулу полностью заключай в \\( ... \\) (внутри строки) или \\[ ... \\] (отдельной формулой). Если переданы «Замечания проверки», исправь перечисленные в них ошибки и верни ответ целиком. Верни один законченный JSON-объект по разделу 9 без оболочек и внешнего текста; только при запросе на перегенерацию хода урока верни объект с единственным полем stages.';
}

const cleanJson = (raw: string) => raw.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '').replace(/\\+(?=(?:frac|dfrac|tfrac|cdot|times|div|left|right|text|operatorname|neq|leq|geq|sqrt|overline|begin|end|\(|\)|\[|\]))/g, '\\\\').replace(/(?<!\\)\\(?!["\\/bfnrtu])/g, '\\\\');
const programRow = (l: Lesson) => ({ id: lessonPlanId(l.subject, l.grade, l.lessonNumber), number: l.lessonNumber, unit: l.unitTopic, topic: l.lessonTopic, lessonType: lessonTypeLabel(l.lessonType) });
const FREE_DEFAULT_TYPE = 'Изучение и освоение нового';

/** The reference keeps the lesson tasks as one «Задачи урока: a; b.» line; the model gets them as the `objectives` it must use. */
export const referenceObjectives = (lesson: Pick<Lesson, 'additionalContext'>) => (lesson.additionalContext ?? '').replace(/^\s*Задачи урока:\s*/, '').replace(/\.\s*$/, '').split(/;\s+/).map(item => item.trim()).filter(Boolean);
const referenceRow = (lesson: Lesson) => ({ id: lessonPlanId(lesson.subject, lesson.grade, lesson.lessonNumber), number: lesson.lessonNumber, unitTopic: lesson.unitTopic, hours: lesson.hours, topic: lesson.lessonTopic, lessonType: lessonTypeLabel(lesson.lessonType), sourceLessonType: lesson.sourceLessonType ?? lesson.lessonType, lessonGoal: lesson.goal, keyConcepts: lesson.keyConcepts, newConcepts: lesson.newConcepts, educationalResults: lesson.plannedResults, objectives: referenceObjectives(lesson), quarter: lesson.quarter, week: lesson.week });
const knownType = (type: string | undefined): type is string => Boolean(type && (stagesByType[type] || type === COMBINED_LESSON_TYPE));
export type CatalogChanges = { lessonType?: string | undefined; basePlan?: PlanJson | undefined; attachmentText?: string | undefined; /** Present when only «Ход урока» of `basePlan` is regenerated. */ regenerate?: { request?: string | undefined } | undefined };
type Regeneration = { request: string | null; current: PlanJson };

/** One exchange under the current contract: the model returns section 9, the service adds the constants and validates. */
async function generateByContract(system: string, input: LessonRequest, meta: PlanMeta, validate: (plan: Plan) => string[], model: GenerationModel, regeneration?: Regeneration, trace?: ModelExchange[]): Promise<Plan> {
  const gateway = createLessonGateway(model, trace);
  let correction = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    const raw = await gateway.stream(regeneration ? REGENERATION_SYSTEM_PROMPT : system, buildUserMessage(input, correction, regeneration));
    if (!raw) throw new Error('Пустой ответ генератора');
    let value: unknown;
    try { value = JSON.parse(cleanJson(raw)); }
    catch (error) { console.warn('Invalid response', attempt, raw.length, String(error)); correction = 'Ответ не был корректным JSON или оборвался. Все обратные слэши в LaTeX должны быть удвоены. Верни один законченный объект.'; continue; }
    const parsed = regeneration ? parseModelStages(value, regeneration.current) : parseModelPlan(value);
    const plan = parsed.plan && modelPlanToPlan(parsed.plan, meta);
    const errors = plan ? validate(plan) : parsed.errors;
    if (plan && errors.length === 0) return plan;
    console.warn('Validation', attempt, errors);
    correction = `Исправь ошибки предыдущей генерации: ${errors.join('; ')}. Повтори генерацию целиком.`;
  }
  throw new Error('Не удалось проверить готовый план');
}

/** Regeneration is based exclusively on the current teacher-edited plan. */
async function regenerateCurrent(current: PlanJson, request: string | undefined, model: GenerationModel, number: number, quarter = 0, week = 0, section = '', trace?: ModelExchange[]): Promise<Plan> {
  const type = lessonTypeKey(lessonTypeLabel(current.lessonType)) ?? current.lessonType;
  const meta: PlanMeta = { number, title: current.title, subject: current.subject, grade: current.grade, section, lessonType: type, durationMinutes: current.durationMinutes, quarter, week };
  const pseudo = { lessonNumber: number, lessonTopic: current.title, lessonType: type, subject: current.subject, grade: current.grade, quarter, week } as Lesson;
  const input: LessonRequest = { operation: 'adapt', topic: current.title, subject: current.subject, grade: current.grade, lessonType: current.lessonType, durationMinutes: current.durationMinutes, additionalPrompt: null, reference: null, courseProgram: null, basePlan: null, attachmentText: null, service: {} };
  return generateByContract(REGENERATION_SYSTEM_PROMPT, input, meta,
    candidate => validateLessonPlan(candidate, pseudo, true, current.durationMinutes, true), model,
    { current, request: request?.trim() || null }, trace);
}

async function generateCatalogByContract(lesson: Lesson, lessons: Lesson[], duration: number, notes: string | undefined, model: GenerationModel, changes: CatalogChanges = {}, trace?: ModelExchange[]): Promise<Plan> {
  const { subject, grade } = lesson;
  if (changes.regenerate && changes.basePlan) {
    const plan = await regenerateCurrent(changes.basePlan, changes.regenerate.request, model, lesson.lessonNumber, lesson.quarter, lesson.week, lesson.unitTopic, trace);
    await saveDigest(makeDigest(plan, lesson.lessonNumber), subject, grade);
    return plan;
  }
  // The reference type stays unless the teacher chose a different one of the seven types.
  const typeChanged = knownType(changes.lessonType) && lessonTypeLabel(changes.lessonType) !== lessonTypeLabel(lesson.lessonType);
  const type = typeChanged && changes.lessonType ? changes.lessonType : lesson.lessonType;
  const effective: Lesson = typeChanged ? { ...lesson, lessonType: type } : lesson;
  const stageSpec = stageSpecFor(type, duration);
  if (type !== COMBINED_LESSON_TYPE && (!stageSpec || stageSpec.minutes.reduce((sum, minutes) => sum + minutes, 0) !== duration)) throw new Error('Ошибка настройки времени урока');
  const seriesNumbers = lessons.filter(l => l.unitTopic === lesson.unitTopic && l.lessonNumber < lesson.lessonNumber).map(l => l.lessonNumber);
  const digests = await loadDigests(seriesNumbers, subject, grade);
  const course = buildLessonContext(lesson, digests);
  const wishes = notes?.trim() || null;
  const attachment = changes.attachmentText?.trim() || null;
  // Section 2 of the prompt: the type is compared with the reference row, the duration with the base plan when there is one, else with 45 minutes.
  const base = changes.regenerate ? undefined : changes.basePlan;
  const baseChanged = Boolean(base) && (base!.durationMinutes !== duration || lessonTypeLabel(base!.lessonType) !== lessonTypeLabel(type));
  const adapt = Boolean(wishes) || Boolean(attachment) || duration !== DEFAULT_DURATION || typeChanged || baseChanged;
  const regeneration: Regeneration | undefined = changes.regenerate && changes.basePlan ? { request: changes.regenerate.request?.trim() || null, current: changes.basePlan } : undefined;
  const input: LessonRequest = {
    // Cases 1a–1d: the teacher changed the type, the duration or added wishes; otherwise case 0a.
    operation: adapt ? 'adapt' : 'generate_from_reference',
    topic: lesson.lessonTopic, subject, grade, lessonType: lessonTypeLabel(type), durationMinutes: duration,
    additionalPrompt: wishes, attachmentText: attachment,
    reference: referenceRow(lesson),
    courseProgram: lessons.map(programRow),
    // While regenerating, the current plan travels inside the regeneration request instead.
    basePlan: adapt && !regeneration ? changes.basePlan ?? null : null,
    service: { requiredStages: stageSpec ?? null, additionalContext: { currentDate: new Date().toISOString().slice(0, 10), seriesPosition: course.seriesPosition ?? null, forbiddenConcepts: course.forbiddenConcepts ?? [], sectionLessons: course.sectionLessons ?? null, previousSeriesTasks: course.previousSeriesTasks ?? [] } },
  };
  const meta: PlanMeta = { number: lesson.lessonNumber, title: lesson.lessonTopic, subject, grade, section: lesson.unitTopic, lessonType: type, durationMinutes: duration, quarter: lesson.quarter, week: lesson.week };
  const plan = await generateByContract(buildSystemPrompt(duration), input, meta,
    candidate => [...validateLessonPlan(candidate, effective, false, duration), ...checkAgainstContext(candidate, lesson, digests)], model, regeneration, trace);
  await saveDigest(makeDigest(plan, lesson.lessonNumber), subject, grade);
  return plan;
}

async function generateFreeByContract(input: FreeLessonInput, trace?: ModelExchange[]): Promise<Plan> {
  if (input.regenerate && input.basePlan) return regenerateCurrent(input.basePlan, input.regenerate.request, input.model ?? DEFAULT_GENERATION_MODEL, 0, 0, 0, '', trace);
  const duration = input.durationMinutes ?? DEFAULT_DURATION;
  // The contract needs one of the seven types; a teacher's own topic defaults to «Изучение нового».
  const type = knownType(input.lessonType) ? input.lessonType : FREE_DEFAULT_TYPE;
  // Case 2: a similar reference row, when one exists, is passed as orientation only.
  const lessons = await loadLessons(input.subject, input.grade);
  const similar = lessons.length ? matchReference(input.topic, lessons) : null;
  const wishes = [input.goal?.trim() ? `Цель урока, заданная учителем: ${input.goal.trim()}` : '', input.notes?.trim() ?? ''].filter(Boolean).join('\n') || null;
  const regeneration: Regeneration | undefined = input.regenerate && input.basePlan ? { request: input.regenerate.request?.trim() || null, current: input.basePlan } : undefined;
  const request: LessonRequest = {
    operation: 'generate',
    topic: input.topic, subject: input.subject, grade: input.grade, lessonType: lessonTypeLabel(type), durationMinutes: duration,
    additionalPrompt: wishes, attachmentText: input.attachmentText?.trim() || null, reference: similar ? referenceRow(similar) : null,
    courseProgram: lessons.length ? lessons.map(programRow) : null,
    basePlan: null,
    service: { requiredStages: stageSpecFor(type, duration) ?? null, additionalContext: { currentDate: new Date().toISOString().slice(0, 10) } },
  };
  const meta: PlanMeta = { number: 0, title: input.topic, subject: input.subject, grade: input.grade, section: '', lessonType: type, durationMinutes: duration, quarter: 0, week: 0 };
  const pseudo = { lessonNumber: 0, lessonTopic: input.topic, lessonType: type, goal: input.goal ?? '', keyConcepts: [], newConcepts: [], quarter: 0, week: 0, subject: input.subject, grade: input.grade } as unknown as Lesson;
  return generateByContract(buildSystemPrompt(duration), request, meta, candidate => validateLessonPlan(candidate, pseudo, true, duration), input.model ?? DEFAULT_GENERATION_MODEL, regeneration, trace);
}

export async function generatePlan(lessonNumber: number, subject = 'Математика', grade = '6 класс', duration: number = DEFAULT_DURATION, notes?: string, model: GenerationModel = DEFAULT_GENERATION_MODEL, changes: CatalogChanges = {}, trace?: ModelExchange[]): Promise<Plan> {
  const lessons = await loadLessons(subject, grade);
  await preloadLessonContext(subject, grade);
  const lesson = lessons.find(l => l.lessonNumber === lessonNumber);
  if (!lesson) throw new Error('Урок не найден');
  return generateCatalogByContract(lesson, lessons, duration, notes, model, changes, trace);
}

export type FreeLessonInput = { subject: string; grade: string; topic: string; model?: GenerationModel | undefined; basePlan?: PlanJson | undefined; regenerate?: { request?: string | undefined } | undefined; attachmentText?: string | undefined; lessonType?: string | undefined; goal?: string | undefined; notes?: string | undefined; durationMinutes?: number | undefined };

/** Free mode: no reference row exists, so the topic and optional parameters come from the teacher. */
export async function generateFreePlan(input: FreeLessonInput, trace?: ModelExchange[]): Promise<Plan> {
  return generateFreeByContract(input, trace);
}
