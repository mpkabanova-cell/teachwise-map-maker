import { getLessons, lessonPlanId, type Lesson } from './lesson-data';
import { stagesByType, stageSpecFor, validateLessonPlan, DEFAULT_DURATION, type Plan } from './lesson-plan';
import { COMBINED_LESSON_TYPE, lessonTypeLabel } from './lesson-types';
import { modelPlanToPlan, parseModelPlan, parseModelStages, type PlanJson, type PlanMeta } from './plan-contract';
import { buildUserMessage, type LessonRequest } from './lesson-request.server';
import { matchReference } from './reference-matcher';
import { LESSON_PLAN_SYSTEM_PROMPT, METHODICAL_RULES } from './lesson-prompt.server';
import { LEGACY_LESSON_PLAN_SYSTEM_PROMPT } from './lesson-prompt-legacy.server';
import type { ModelExchange, PromptVersion } from './generation-api';
import { createLessonGateway } from './lesson-gateway.server';
import { buildLessonContext, checkAgainstContext, makeDigest } from './lesson-context';
import { loadDigests, saveDigest } from './lesson-digests.server';
import { SCENARIO_RULES, validateScenario } from './scenario-rules.server';
import { legacyStagesByType } from './legacy-stage-schemas';

export function buildSystemPrompt(duration: number = DEFAULT_DURATION, version: PromptVersion = 'v0712') {
  if (version === 'old') return LEGACY_LESSON_PLAN_SYSTEM_PROMPT;
  return LESSON_PLAN_SYSTEM_PROMPT + '\n\n' + METHODICAL_RULES + '\nТехнический контракт сервиса: этот урок длится ровно ' + duration + ' минут; сумма stages[i].durationMinutes обязана быть ' + duration + '. Данные запроса приходят в сообщении пользователя по шаблону сервиса; значение «не передано» означает, что параметра нет. Если в служебных параметрах передан requiredStages, используй точные названия, порядок и минуты его этапов. Каждую формулу полностью заключай в \\( ... \\) (внутри строки) или \\[ ... \\] (отдельной формулой). Если переданы «Замечания проверки», исправь перечисленные в них ошибки и верни ответ целиком. Верни один законченный JSON-объект по разделу 9 без оболочек и внешнего текста; только при запросе на перегенерацию хода урока верни объект с единственным полем stages.';
}

const cleanJson = (raw: string) => raw.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '').replace(/\\+(?=(?:frac|dfrac|tfrac|cdot|times|div|left|right|text|operatorname|neq|leq|geq|sqrt|overline|begin|end|\(|\)|\[|\]))/g, '\\\\').replace(/(?<!\\)\\(?!["\\/bfnrtu])/g, '\\\\');
const programRow = (l: Lesson) => ({ id: lessonPlanId(l.subject, l.grade, l.lessonNumber), number: l.lessonNumber, unit: l.unitTopic, topic: l.lessonTopic, lessonType: lessonTypeLabel(l.lessonType) });
const FREE_DEFAULT_TYPE = 'Изучение и освоение нового';

const referenceRow = (lesson: Lesson) => ({ id: lessonPlanId(lesson.subject, lesson.grade, lesson.lessonNumber), number: lesson.lessonNumber, unitTopic: lesson.unitTopic, hours: lesson.hours, topic: lesson.lessonTopic, lessonType: lessonTypeLabel(lesson.lessonType), sourceLessonType: lesson.sourceLessonType ?? lesson.lessonType, lessonGoal: lesson.goal, keyConcepts: lesson.keyConcepts, newConcepts: lesson.newConcepts, educationalResults: lesson.plannedResults, additionalContext: lesson.additionalContext, quarter: lesson.quarter, week: lesson.week });
const knownType = (type: string | undefined): type is string => Boolean(type && (stagesByType[type] || type === COMBINED_LESSON_TYPE));
export type CatalogChanges = { lessonType?: string | undefined; basePlan?: PlanJson | undefined; attachmentText?: string | undefined; /** Present when only «Ход урока» of `basePlan` is regenerated. */ regenerate?: { request?: string | undefined } | undefined };
type Regeneration = { request: string | null; current: PlanJson };

/** One exchange under the current contract: the model returns section 9, the service adds the constants and validates. */
async function generateByContract(system: string, input: LessonRequest, meta: PlanMeta, validate: (plan: Plan) => string[], regeneration?: Regeneration, trace?: ModelExchange[]): Promise<Plan> {
  const apiKey = process.env['PENROUTER_API_KEY'];
  if (!apiKey) throw new Error('Сервис генерации временно недоступен');
  const gateway = createLessonGateway(apiKey, undefined, trace);
  let correction = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    const raw = await gateway.stream(system, buildUserMessage(input, correction, regeneration));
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

async function generateCatalogByContract(lesson: Lesson, lessons: Lesson[], duration: number, notes: string | undefined, changes: CatalogChanges = {}, trace?: ModelExchange[]): Promise<Plan> {
  const { subject, grade } = lesson;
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
  const adapt = Boolean(wishes) || Boolean(attachment) || duration !== DEFAULT_DURATION || typeChanged;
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
  const special = !typeChanged && lesson.lessonNumber === 39 && subject === 'Математика' && grade === '6 класс';
  const plan = await generateByContract(buildSystemPrompt(duration) + (special ? '\n\n' + SCENARIO_RULES : ''), input, meta,
    candidate => [...validateLessonPlan(candidate, effective, false, duration), ...checkAgainstContext(candidate, lesson, digests), ...(special ? validateScenario(candidate) : [])], regeneration, trace);
  await saveDigest(makeDigest(plan, lesson.lessonNumber), subject, grade);
  return plan;
}

async function generateFreeByContract(input: FreeLessonInput, trace?: ModelExchange[]): Promise<Plan> {
  const duration = input.durationMinutes ?? DEFAULT_DURATION;
  // The contract needs one of the seven types; a teacher's own topic defaults to «Изучение нового».
  const type = knownType(input.lessonType) ? input.lessonType : FREE_DEFAULT_TYPE;
  // Case 2: a similar reference row, when one exists, is passed as orientation only.
  const lessons = getLessons(input.subject, input.grade);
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
  return generateByContract(buildSystemPrompt(duration), request, meta, candidate => validateLessonPlan(candidate, pseudo, true, duration), regeneration, trace);
}

export async function generatePlan(lessonNumber: number, subject = 'Математика', grade = '6 класс', duration: number = DEFAULT_DURATION, notes?: string, promptVersion: PromptVersion = 'v0712', changes: CatalogChanges = {}, trace?: ModelExchange[]): Promise<Plan> {
  const lessons = getLessons(subject, grade);
  const lesson = lessons.find(l => l.lessonNumber === lessonNumber);
  if (!lesson) throw new Error('Урок не найден');
  if (promptVersion !== 'old') return generateCatalogByContract(lesson, lessons, duration, notes, changes, trace);
  const index = lessons.indexOf(lesson);
  const seriesNumbers = lessons.filter(l => l.unitTopic === lesson.unitTopic && l.lessonNumber < lesson.lessonNumber).map(l => l.lessonNumber);
  const digests = await loadDigests(seriesNumbers, subject, grade);
  const context = {source_mode: 'catalog', currentDate: new Date().toISOString().slice(0,10), subject, grade, lesson, teacherWishes: notes?.trim() || null, previousLesson:lessons[index-1] ?? null, previousLesson2:lessons[index-2] ?? null, nextLesson:lessons[index+1] ?? null, nextLesson2:lessons[index+2] ?? null, ...buildLessonContext(lesson, digests)};
  const apiKey = process.env['PENROUTER_API_KEY'];
  if (!apiKey) throw new Error('Сервис генерации временно недоступен');
  const stageSpec = stageSpecFor(lesson.lessonType, duration, promptVersion);
  if (!stageSpec || stageSpec.minutes.reduce((sum, minutes) => sum + minutes, 0) !== duration) throw new Error('Ошибка настройки времени урока');
  const gateway = createLessonGateway(apiKey, undefined, trace);
  let correction = '';
  for (let attempt=0; attempt<2; attempt++) {
    const system = buildSystemPrompt(duration, promptVersion);
    const raw = await gateway.stream(system, JSON.stringify({...context, durationMinutes:duration, requiredStages:stageSpec, correction}));
    if (!raw) throw new Error('Пустой ответ генератора');
    let plan: Plan;
    let cleaned = '';
    try {
      cleaned = raw.replace(/^```(?:json)?\s*|\s*```$/g,'').replace(/\\+(?=(?:frac|dfrac|tfrac|cdot|times|div|left|right|text|operatorname|neq|leq|geq|sqrt|overline|begin|end|\(|\)|\[|\]))/g, '\\\\').replace(/(?<!\\)\\(?!["\\/bfnrtu])/g, '\\\\');
      const parsed = JSON.parse(cleaned) as Plan & {plans?: Plan[]};
      plan = parsed.plans?.[0] ?? parsed;
    }
    catch (error) { const pos = Number(String(error).match(/position (\d+)/)?.[1]); console.warn('Invalid response', attempt, raw.length, String(error), Number.isFinite(pos) ? cleaned.slice(Math.max(0,pos-50),pos+50) : ''); correction = 'Ответ не был корректным JSON или оборвался. Все обратные слэши в LaTeX должны быть удвоены для корректного JSON. Верни один законченный объект.'; continue; }
    if (promptVersion === 'old' && plan && typeof plan === 'object' && !plan.homework) plan.homework = { content: '' };
    if (plan && typeof plan === 'object') plan.lesson = {...(plan.lesson ?? {}), subject, grade, quarter:lesson.quarter, week:lesson.week} as Plan['lesson'];
    if (plan && typeof plan === 'object') plan = JSON.parse(JSON.stringify(plan, (_k, v) => typeof v === 'string' ? v.replace(/^ {2,}(?=\d+\.\s|\*\*)/gm, '').replace(/²/g, '^2').replace(/³/g, '^3') : v)) as Plan;
    const errors = [...validateLessonPlan(plan,lesson,false,duration,promptVersion), ...checkAgainstContext(plan, lesson, digests)];
    if (errors.length === 0) { await saveDigest(makeDigest(plan, lesson.lessonNumber), subject, grade); return plan; }
    console.warn('Validation', attempt, errors);
    correction = `Исправь ошибки предыдущей генерации: ${errors.join('; ')}. Повтори генерацию целиком.`;
  }
  throw new Error('Не удалось проверить готовый план');
}

export type FreeLessonInput = { subject: string; grade: string; topic: string; basePlan?: PlanJson | undefined; regenerate?: { request?: string | undefined } | undefined; attachmentText?: string | undefined; lessonType?: string | undefined; goal?: string | undefined; notes?: string | undefined; durationMinutes?: number | undefined; promptVersion?: PromptVersion | undefined };
export const FREE_LESSON_TYPES = ['Изучение и освоение нового', 'Закрепление и применение', 'Систематизация и обобщение', 'Контроль и оценивание результатов'];

/** Free mode: no reference row exists, so the topic and optional parameters come from the teacher. */
export async function generateFreePlan(input: FreeLessonInput, trace?: ModelExchange[]): Promise<Plan> {
  if ((input.promptVersion ?? 'v0712') !== 'old') return generateFreeByContract(input, trace);
  const apiKey = process.env['PENROUTER_API_KEY'];
  if (!apiKey) throw new Error('Сервис генерации временно недоступен');
  const duration = input.durationMinutes ?? DEFAULT_DURATION;
  const promptVersion = input.promptVersion ?? 'v0712';
  const schemas = promptVersion === 'old' ? legacyStagesByType : stagesByType;
  const chosenType = input.lessonType && schemas[input.lessonType] ? input.lessonType : undefined;
  const requiredStages = chosenType
    ? stageSpecFor(chosenType, duration, promptVersion)
    : Object.fromEntries(FREE_LESSON_TYPES.map(t => [t, stageSpecFor(t, duration, promptVersion)]));
  const context = { source_mode: 'free', currentDate: new Date().toISOString().slice(0,10), subject: input.subject, grade: input.grade, lesson_topic: input.topic, lesson_type: chosenType ?? null, lesson_goal: input.goal || null, additional_context: input.notes || null, durationMinutes: duration };
  const gateway = createLessonGateway(apiKey, undefined, trace);
  let correction = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    const raw = await gateway.stream(buildSystemPrompt(duration, promptVersion), JSON.stringify({ ...context, requiredStages, correction }));
    if (!raw) throw new Error('Пустой ответ генератора');
    let plan: Plan;
    try { const cleaned = raw.replace(/^```(?:json)?\s*|\s*```$/g,'').replace(/\\+(?=(?:frac|dfrac|tfrac|cdot|times|div|left|right|text|operatorname|neq|leq|geq|sqrt|overline|begin|end|\(|\)|\[|\]))/g, '\\\\').replace(/(?<!\\)\\(?!["\\/bfnrtu])/g, '\\\\'); const parsed = JSON.parse(cleaned) as Plan & {plans?: Plan[]}; plan = parsed.plans?.[0] ?? parsed; }
    catch (error) { console.warn('Invalid free response', attempt, String(error)); correction = 'Ответ не был корректным JSON или оборвался. Все обратные слэши в LaTeX должны быть удвоены. Верни один законченный объект.'; continue; }
    if (!plan || typeof plan !== 'object') { correction = 'Верни один объект плана.'; continue; }
    if (promptVersion === 'old' && !plan.homework) plan.homework = { content: '' };
    const type = chosenType ?? plan.lesson?.lessonType;
    plan.lesson = { ...(plan.lesson ?? {}), number: 0, title: input.topic, subject: input.subject, grade: input.grade, quarter: 0, week: 0, durationMinutes: plan.lesson?.durationMinutes ?? duration, lessonType: type } as Plan['lesson'];
    if (plan && typeof plan === 'object') plan = JSON.parse(JSON.stringify(plan, (_k, v) => typeof v === 'string' ? v.replace(/^ {2,}(?=\d+\.\s|\*\*)/gm, '').replace(/²/g, '^2').replace(/³/g, '^3') : v)) as Plan;
    const pseudo = { lessonNumber: 0, lessonTopic: input.topic, lessonType: type, goal: input.goal ?? '', keyConcepts: [], newConcepts: [], quarter: 0, week: 0, subject: input.subject, grade: input.grade } as unknown as Lesson;
    const typeAllowed = Boolean(schemas[type]);
    const errors = typeAllowed ? validateLessonPlan(plan, pseudo, true, duration, promptVersion) : [`Тип урока должен быть одним из: ${FREE_LESSON_TYPES.join(', ')}`];
    if (errors.length === 0) return plan;
    console.warn('Free validation', attempt, errors);
    correction = `Исправь ошибки предыдущей генерации: ${errors.join('; ')}. Повтори генерацию целиком.`;
  }
  throw new Error('Не удалось проверить готовый план');
}
