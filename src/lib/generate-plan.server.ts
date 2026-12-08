import { getLessons, type Lesson } from './lesson-data';
import { stagesByType, stageSpecFor, validateLessonPlan, DEFAULT_DURATION, COMBINED_COMPONENT_TYPES, type Plan } from './lesson-plan';
import { COMBINED_LESSON_TYPE } from './lesson-types';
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
  return LESSON_PLAN_SYSTEM_PROMPT + '\n' + METHODICAL_RULES + '\n\nТехнический контракт сервиса: requiredStages обязателен — используй точные названия, порядок и минуты его этапов. Этот урок длится ровно ' + duration + ' минут; сумма durationMinutes этапов и lesson.durationMinutes обязана быть ' + duration + '. Каждую формулу полностью заключай в \\( ... \\) или \\[ ... \\]. В каждом этапе строго последовательно заполни «**Цель этапа:** …», «**Деятельность учителя**», «**Деятельность учащихся**», «**Результат этапа:** …» и техническое поле редактора «**Материалы:** …». Верни один законченный JSON-объект без оболочек и внешнего текста.';
}

export async function generatePlan(lessonNumber: number, subject = 'Математика', grade = '6 класс', duration: number = DEFAULT_DURATION, notes?: string, promptVersion: PromptVersion = 'v0712'): Promise<Plan> {
  const lessons = getLessons(subject, grade);
  const lesson = lessons.find(l => l.lessonNumber === lessonNumber);
  if (!lesson) throw new Error('Урок не найден');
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
    const wishesRule = notes ? '\n\nПожелания учителя переданы в teacherWishes. Учти их при составлении плана, если они не противоречат методическим правилам и техническому контракту.' : '';
    const raw = await gateway.stream(system + (promptVersion === 'old' ? '' : '\n\n' + SCENARIO_RULES) + wishesRule, JSON.stringify({...context, durationMinutes:duration, requiredStages:stageSpec, correction}));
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
    const errors = [...validateLessonPlan(plan,lesson,false,duration,promptVersion), ...checkAgainstContext(plan, lesson, digests), ...(promptVersion === 'old' ? [] : validateScenario(plan))];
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
  const apiKey = process.env['PENROUTER_API_KEY'];
  if (!apiKey) throw new Error('Сервис генерации временно недоступен');
  const duration = input.durationMinutes ?? DEFAULT_DURATION;
  const promptVersion = input.promptVersion ?? 'v0712';
  const schemas = promptVersion === 'old' ? legacyStagesByType : stagesByType;
  // The new methodology has no fixed stage list for a combined lesson: it is composed from the component types.
  const combined = promptVersion !== 'old' && input.lessonType === COMBINED_LESSON_TYPE;
  const chosenType = input.lessonType && (schemas[input.lessonType] || combined) ? input.lessonType : undefined;
  const requiredStages = chosenType && !combined
    ? stageSpecFor(chosenType, duration, promptVersion)
    : Object.fromEntries((combined ? COMBINED_COMPONENT_TYPES : FREE_LESSON_TYPES).map(t => [t, stageSpecFor(t, duration, promptVersion)]));
  const context = { source_mode: 'free', currentDate: new Date().toISOString().slice(0,10), subject: input.subject, grade: input.grade, lesson_topic: input.topic, lesson_type: chosenType ?? null, lesson_goal: input.goal || null, additional_context: input.notes || null, durationMinutes: duration };
  const typeNote = combined
    ? `lesson.lessonType — точно «${COMBINED_LESSON_TYPE}». requiredStages содержит базовые последовательности составляющих типов: собери из них 3–4 укрупнённых этапа, не дублируя общие постановку задачи, актуализацию и подведение итогов; каждому дидактическому направлению отведи различимую содержательную деятельность и результат; названия бери из этапов составляющих типов или кратко объединяй их, не создавая абстрактных этапов «Общая работа». Не копируй этапы одного ключа целиком.`
    : chosenType
      ? `lesson.lessonType — точно «${chosenType}»; этапы и минуты — по requiredStages.`
      : `Выбери lesson.lessonType строго из ключей requiredStages (${FREE_LESSON_TYPES.join(', ')}) и используй этапы и минуты этого ключа.`;
  const freeNote = `\n\nРежим free: справочника нет. lesson.number = null, section/quarter/week = null. lesson.title — точно «${input.topic}». ${typeNote} ${input.goal ? 'Цель урока воспроизведи дословно.' : 'Цель урока сформулируй сам.'} Длительность ровно ${duration} минут. Правила про дословную цель и запрет новых понятий из справочника здесь не действуют: новые понятия вводи только при дидактическом основании в рамках темы.`;
  const gateway = createLessonGateway(apiKey);
  let correction = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    const raw = await gateway.stream(buildSystemPrompt(duration, promptVersion) + (promptVersion === 'old' ? '' : '\n\n' + SCENARIO_RULES + freeNote), JSON.stringify({ ...context, requiredStages, correction }));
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
    const typeAllowed = Boolean(schemas[type]) || (promptVersion !== 'old' && type === COMBINED_LESSON_TYPE);
    const errors = typeAllowed ? validateLessonPlan(plan, pseudo, true, duration, promptVersion) : [`Тип урока должен быть одним из: ${FREE_LESSON_TYPES.join(', ')}`];
    if (errors.length === 0) return plan;
    console.warn('Free validation', attempt, errors);
    correction = `Исправь ошибки предыдущей генерации: ${errors.join('; ')}. Повтори генерацию целиком.`;
  }
  throw new Error('Не удалось проверить готовый план');
}
