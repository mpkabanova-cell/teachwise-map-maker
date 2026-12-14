import { getLessons, lessonPlanId, type Lesson } from './lesson-data';
import { stagesByType, stageSpecFor, validateLessonPlan, DEFAULT_DURATION, type Plan } from './lesson-plan';
import { COMBINED_LESSON_TYPE, lessonTypeLabel } from './lesson-types';
import { modelPlanToPlan, parseModelPlan, type PlanMeta } from './plan-contract';
import { LESSON_PLAN_SYSTEM_PROMPT, METHODICAL_RULES } from './lesson-prompt.server';
import { LEGACY_LESSON_PLAN_SYSTEM_PROMPT } from './lesson-prompt-legacy.server';
import type { PromptVersion } from './generation-api';
import { createLessonGateway } from './lesson-gateway.server';
import { buildLessonContext, checkAgainstContext, makeDigest } from './lesson-context';
import { loadDigests, saveDigest } from './lesson-digests.server';
import { SCENARIO_RULES, validateScenario } from './scenario-rules.server';
import { legacyStagesByType } from './legacy-stage-schemas';

export function buildSystemPrompt(duration: number = DEFAULT_DURATION, version: PromptVersion = 'v0712') {
  if (version === 'old') return LEGACY_LESSON_PLAN_SYSTEM_PROMPT;
  return LESSON_PLAN_SYSTEM_PROMPT + '\n\n' + METHODICAL_RULES + '\nТехнический контракт сервиса: этот урок длится ровно ' + duration + ' минут; сумма stages[i].durationMinutes обязана быть ' + duration + '. Если передан requiredStages, используй точные названия, порядок и минуты его этапов. Каждую формулу полностью заключай в \\( ... \\) (внутри строки) или \\[ ... \\] (отдельной формулой). Если поле correction не пустое, исправь перечисленные в нём ошибки и верни план целиком. Верни один законченный JSON-объект по разделу 9 без оболочек и внешнего текста.';
}

const cleanJson = (raw: string) => raw.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '').replace(/\\+(?=(?:frac|dfrac|tfrac|cdot|times|div|left|right|text|operatorname|neq|leq|geq|sqrt|overline|begin|end|\(|\)|\[|\]))/g, '\\\\').replace(/(?<!\\)\\(?!["\\/bfnrtu])/g, '\\\\');
const programRow = (l: Lesson) => ({ id: lessonPlanId(l.subject, l.grade, l.lessonNumber), number: l.lessonNumber, unit: l.unitTopic, topic: l.lessonTopic, lessonType: lessonTypeLabel(l.lessonType) });
/** The ordered course programme of the subject and parallel, or null when the service has none. */
const courseProgramFor = (subject: string, grade: string) => { const rows = getLessons(subject, grade); return rows.length ? rows.map(programRow) : null; };

/** One exchange under the current contract: the model returns section 9, the service adds the constants and validates. */
async function generateByContract(system: string, input: Record<string, unknown>, meta: PlanMeta, validate: (plan: Plan) => string[]): Promise<Plan> {
  const apiKey = process.env['PENROUTER_API_KEY'];
  if (!apiKey) throw new Error('Сервис генерации временно недоступен');
  const gateway = createLessonGateway(apiKey);
  let correction = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    const raw = await gateway.stream(system, JSON.stringify({ ...input, correction }));
    if (!raw) throw new Error('Пустой ответ генератора');
    let value: unknown;
    try { value = JSON.parse(cleanJson(raw)); }
    catch (error) { console.warn('Invalid response', attempt, raw.length, String(error)); correction = 'Ответ не был корректным JSON или оборвался. Все обратные слэши в LaTeX должны быть удвоены. Верни один законченный объект по разделу 9.'; continue; }
    const parsed = parseModelPlan(value);
    const plan = parsed.plan && modelPlanToPlan(parsed.plan, meta);
    const errors = plan ? validate(plan) : parsed.errors;
    if (plan && errors.length === 0) return plan;
    console.warn('Validation', attempt, errors);
    correction = `Исправь ошибки предыдущей генерации: ${errors.join('; ')}. Повтори генерацию целиком.`;
  }
  throw new Error('Не удалось проверить готовый план');
}

async function generateCatalogByContract(lesson: Lesson, lessons: Lesson[], duration: number, notes: string | undefined): Promise<Plan> {
  const { subject, grade } = lesson;
  const stageSpec = stageSpecFor(lesson.lessonType, duration);
  if (!stageSpec || stageSpec.minutes.reduce((sum, minutes) => sum + minutes, 0) !== duration) throw new Error('Ошибка настройки времени урока');
  const seriesNumbers = lessons.filter(l => l.unitTopic === lesson.unitTopic && l.lessonNumber < lesson.lessonNumber).map(l => l.lessonNumber);
  const digests = await loadDigests(seriesNumbers, subject, grade);
  const course = buildLessonContext(lesson, digests);
  const wishes = notes?.trim() || null;
  const input = {
    // The teacher changed the reference parameters when wishes or a non-default duration are given.
    operation: wishes || duration !== DEFAULT_DURATION ? 'adapt' : 'generate',
    source_mode: 'catalog',
    topic: lesson.lessonTopic, subject, grade, lessonType: lessonTypeLabel(lesson.lessonType), durationMinutes: duration,
    additionalPrompt: wishes, attachmentText: null,
    reference: { id: lessonPlanId(subject, grade, lesson.lessonNumber), number: lesson.lessonNumber, unitTopic: lesson.unitTopic, hours: lesson.hours, topic: lesson.lessonTopic, lessonType: lessonTypeLabel(lesson.lessonType), sourceLessonType: lesson.sourceLessonType ?? lesson.lessonType, lessonGoal: lesson.goal, keyConcepts: lesson.keyConcepts, newConcepts: lesson.newConcepts, educationalResults: lesson.plannedResults, additionalContext: lesson.additionalContext, quarter: lesson.quarter, week: lesson.week },
    courseProgram: lessons.map(programRow),
    basePlan: null,
    requiredStages: stageSpec,
    additionalContext: { currentDate: new Date().toISOString().slice(0, 10), seriesPosition: course.seriesPosition ?? null, forbiddenConcepts: course.forbiddenConcepts ?? [], sectionLessons: course.sectionLessons ?? null, previousSeriesTasks: course.previousSeriesTasks ?? [] },
  };
  const meta: PlanMeta = { number: lesson.lessonNumber, title: lesson.lessonTopic, subject, grade, section: lesson.unitTopic, lessonType: lesson.lessonType, durationMinutes: duration, quarter: lesson.quarter, week: lesson.week };
  const special = lesson.lessonNumber === 39 && subject === 'Математика' && grade === '6 класс';
  const plan = await generateByContract(buildSystemPrompt(duration) + (special ? '\n\n' + SCENARIO_RULES : ''), input, meta,
    candidate => [...validateLessonPlan(candidate, lesson, false, duration), ...checkAgainstContext(candidate, lesson, digests), ...validateScenario(candidate)]);
  await saveDigest(makeDigest(plan, lesson.lessonNumber), subject, grade);
  return plan;
}

async function generateFreeByContract(input: FreeLessonInput): Promise<Plan> {
  const duration = input.durationMinutes ?? DEFAULT_DURATION;
  // The contract needs one of the seven types; with none chosen the model composes the sequence itself.
  const type = input.lessonType && (stagesByType[input.lessonType] || input.lessonType === COMBINED_LESSON_TYPE) ? input.lessonType : COMBINED_LESSON_TYPE;
  const wishes = [input.goal?.trim() ? `Цель урока, заданная учителем: ${input.goal.trim()}` : '', input.notes?.trim() ?? ''].filter(Boolean).join('\n') || null;
  const request = {
    operation: 'generate', source_mode: 'free',
    topic: input.topic, subject: input.subject, grade: input.grade, lessonType: lessonTypeLabel(type), durationMinutes: duration,
    additionalPrompt: wishes, attachmentText: null, reference: null,
    courseProgram: courseProgramFor(input.subject, input.grade),
    basePlan: null,
    requiredStages: stageSpecFor(type, duration) ?? null,
    additionalContext: { currentDate: new Date().toISOString().slice(0, 10) },
  };
  const meta: PlanMeta = { number: 0, title: input.topic, subject: input.subject, grade: input.grade, section: '', lessonType: type, durationMinutes: duration, quarter: 0, week: 0 };
  const pseudo = { lessonNumber: 0, lessonTopic: input.topic, lessonType: type, goal: input.goal ?? '', keyConcepts: [], newConcepts: [], quarter: 0, week: 0, subject: input.subject, grade: input.grade } as unknown as Lesson;
  return generateByContract(buildSystemPrompt(duration), request, meta, candidate => validateLessonPlan(candidate, pseudo, true, duration));
}

export async function generatePlan(lessonNumber: number, subject = 'Математика', grade = '6 класс', duration: number = DEFAULT_DURATION, notes?: string, promptVersion: PromptVersion = 'v0712'): Promise<Plan> {
  const lessons = getLessons(subject, grade);
  const lesson = lessons.find(l => l.lessonNumber === lessonNumber);
  if (!lesson) throw new Error('Урок не найден');
  if (promptVersion !== 'old') return generateCatalogByContract(lesson, lessons, duration, notes);
  const index = lessons.indexOf(lesson);
  const seriesNumbers = lessons.filter(l => l.unitTopic === lesson.unitTopic && l.lessonNumber < lesson.lessonNumber).map(l => l.lessonNumber);
  const digests = await loadDigests(seriesNumbers, subject, grade);
  const context = {source_mode: 'catalog', currentDate: new Date().toISOString().slice(0,10), subject, grade, lesson, teacherWishes: notes?.trim() || null, previousLesson:lessons[index-1] ?? null, previousLesson2:lessons[index-2] ?? null, nextLesson:lessons[index+1] ?? null, nextLesson2:lessons[index+2] ?? null, ...buildLessonContext(lesson, digests)};
  const apiKey = process.env['PENROUTER_API_KEY'];
  if (!apiKey) throw new Error('Сервис генерации временно недоступен');
  const stageSpec = stageSpecFor(lesson.lessonType, duration, promptVersion);
  if (!stageSpec || stageSpec.minutes.reduce((sum, minutes) => sum + minutes, 0) !== duration) throw new Error('Ошибка настройки времени урока');
  const gateway = createLessonGateway(apiKey);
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

export type FreeLessonInput = { subject: string; grade: string; topic: string; lessonType?: string | undefined; goal?: string | undefined; notes?: string | undefined; durationMinutes?: number | undefined; promptVersion?: PromptVersion | undefined };
export const FREE_LESSON_TYPES = ['Изучение и освоение нового', 'Закрепление и применение', 'Систематизация и обобщение', 'Контроль и оценивание результатов'];

/** Free mode: no reference row exists, so the topic and optional parameters come from the teacher. */
export async function generateFreePlan(input: FreeLessonInput): Promise<Plan> {
  if ((input.promptVersion ?? 'v0712') !== 'old') return generateFreeByContract(input);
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
  const gateway = createLessonGateway(apiKey);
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
