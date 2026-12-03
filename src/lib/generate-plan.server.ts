import { getLessons, type Lesson } from './lesson-data';
import { stagesByType, stageSpecFor, validateLessonPlan, DEFAULT_DURATION, type Plan } from './lesson-plan';
import { LESSON_PLAN_SYSTEM_PROMPT, METHODICAL_RULES } from './lesson-prompt.server';
import { createLessonGateway } from './lesson-gateway.server';
import { buildLessonContext, checkAgainstContext, makeDigest } from './lesson-context';
import { loadDigests, saveDigest } from './lesson-digests.server';
import { SCENARIO_RULES, validateScenario } from './scenario-rules.server';

export function buildSystemPrompt(duration: number = DEFAULT_DURATION) {
  return LESSON_PLAN_SYSTEM_PROMPT + '\n' + METHODICAL_RULES + '\n\nДля одного выбранного урока верни только один JSON-объект плана по контракту раздела 9, без оболочки format/source/plans и без markdown-ограждений. Все обязательные содержательные строки заполни. Названия этапов и минуты точно соответствуют указанному ниже списку. Цель воспроизведи дословно. Не используй HTML. Не придумывай новые понятия. Если тип урока не входит в четыре перечисленных в промпте, следуй дополнительной схеме из входных данных. Этот урок длится ровно ' + duration + ' минут: перед ответом сложи durationMinutes всех этапов, сумма обязана быть ' + duration + '; сумма также должна совпадать с lesson.durationMinutes. Каждую формулу полностью заключай в \\( ... \\) или \\[ ... \\], не оставляй команд LaTeX вне этих границ. В каждом этапе сразу после заголовка «### N. Название» отдельной строкой пиши «**Цель этапа:** …» — одно предложение о том, чего достигают на этапе; затем блоки «**Деятельность учителя**», «**Деятельность учащихся**», «**Материалы:**». Блок «Результат этапа» не пиши. Действия учащихся описывай так, чтобы их можно было включить в сценарий учителя. Для урока открытия нового знания проблемная ситуация и постановка учебной задачи — два отдельных этапа; примеры с разбором включай в этап открытия нового знания; в самостоятельной работе дай основной вариант, дополнительный вариант повышенной сложности и ответы с пояснениями для самопроверки основного варианта; подсказки при ошибках включай во взаимопроверку; в рефлексии — «Светофор», запись в листе самооценки и указание на домашнее задание. В каждом этапе делай переносы строк перед заголовками и списками Markdown. Верни полноценные конкретные задания, решения и ответы в содержании. Излагай компактно, чтобы закончить JSON без обрыва.';
}

export async function generatePlan(lessonNumber: number, subject = 'Математика', grade = '6 класс', duration: number = DEFAULT_DURATION): Promise<Plan> {
  const lessons = getLessons(subject, grade);
  const lesson = lessons.find(l => l.lessonNumber === lessonNumber);
  if (!lesson) throw new Error('Урок не найден');
  const index = lessons.indexOf(lesson);
  const seriesNumbers = lessons.filter(l => l.unitTopic === lesson.unitTopic && l.lessonNumber < lesson.lessonNumber).map(l => l.lessonNumber);
  const digests = await loadDigests(seriesNumbers, subject, grade);
  const context = {currentDate: new Date().toISOString().slice(0,10), subject, grade, lesson, previousLesson:lessons[index-1] ?? null, previousLesson2:lessons[index-2] ?? null, nextLesson:lessons[index+1] ?? null, nextLesson2:lessons[index+2] ?? null, ...buildLessonContext(lesson, digests)};
  const apiKey = process.env['PENROUTER_API_KEY'];
  if (!apiKey) throw new Error('Сервис генерации временно недоступен');
  const stageSpec = stageSpecFor(lesson.lessonType, duration);
  if (!stageSpec || stageSpec.minutes.reduce((sum, minutes) => sum + minutes, 0) !== duration) throw new Error('Ошибка настройки времени урока');
  const gateway = createLessonGateway(apiKey);
  let correction = '';
  for (let attempt=0; attempt<2; attempt++) {
    const system = buildSystemPrompt(duration);
    const raw = await gateway.stream(system + '\n\n' + SCENARIO_RULES, JSON.stringify({...context, durationMinutes:duration, requiredStages:stageSpec, correction}));
    if (!raw) throw new Error('Пустой ответ генератора');
    let plan: Plan;
    let cleaned = '';
    try {
      cleaned = raw.replace(/^```(?:json)?\s*|\s*```$/g,'').replace(/\\+(?=(?:frac|dfrac|tfrac|cdot|times|div|left|right|text|operatorname|neq|leq|geq|sqrt|overline|begin|end|\(|\)|\[|\]))/g, '\\\\').replace(/(?<!\\)\\(?!["\\/bfnrtu])/g, '\\\\');
      const parsed = JSON.parse(cleaned) as Plan & {plans?: Plan[]};
      plan = parsed.plans?.[0] ?? parsed;
    }
    catch (error) { const pos = Number(String(error).match(/position (\d+)/)?.[1]); console.warn('Invalid response', attempt, raw.length, String(error), Number.isFinite(pos) ? cleaned.slice(Math.max(0,pos-50),pos+50) : ''); correction = 'Ответ не был корректным JSON или оборвался. Все обратные слэши в LaTeX должны быть удвоены для корректного JSON. Верни один законченный объект.'; continue; }
    if (plan && typeof plan === 'object') plan.lesson = {...(plan.lesson ?? {}), subject, grade, quarter:lesson.quarter, week:lesson.week} as Plan['lesson'];
    if (plan && typeof plan === 'object') plan = JSON.parse(JSON.stringify(plan, (_k, v) => typeof v === 'string' ? v.replace(/^ {2,}(?=\d+\.\s|\*\*)/gm, '').replace(/²/g, '^2').replace(/³/g, '^3') : v)) as Plan;
    const errors = [...validateLessonPlan(plan,lesson,false,duration), ...checkAgainstContext(plan, lesson, digests), ...validateScenario(plan)];
    if (errors.length === 0) { await saveDigest(makeDigest(plan, lesson.lessonNumber), subject, grade); return plan; }
    console.warn('Validation', attempt, errors);
    correction = `Исправь ошибки предыдущей генерации: ${errors.join('; ')}. Повтори генерацию целиком.`;
  }
  throw new Error('Не удалось проверить готовый план');
}

export type FreeLessonInput = { subject: string; grade: string; topic: string; lessonType?: string | undefined; goal?: string | undefined; notes?: string | undefined; durationMinutes?: number | undefined };
export const FREE_LESSON_TYPES = ['урок открытия нового знания', 'урок закрепления знаний', 'урок применения знаний', 'урок контроля'];

/** Free mode: no reference row exists, so the topic and optional parameters come from the teacher. */
export async function generateFreePlan(input: FreeLessonInput): Promise<Plan> {
  const apiKey = process.env['PENROUTER_API_KEY'];
  if (!apiKey) throw new Error('Сервис генерации временно недоступен');
  const duration = input.durationMinutes ?? DEFAULT_DURATION;
  const chosenType = input.lessonType && stagesByType[input.lessonType] ? input.lessonType : undefined;
  const requiredStages = chosenType ? stageSpecFor(chosenType, duration) : Object.fromEntries(FREE_LESSON_TYPES.map(t => [t, stageSpecFor(t, duration)]));
  const context = { source_mode: 'free', currentDate: new Date().toISOString().slice(0,10), subject: input.subject, grade: input.grade, lesson_topic: input.topic, lesson_type: chosenType ?? null, lesson_goal: input.goal || null, additional_context: input.notes || null, durationMinutes: duration };
  const freeNote = `\n\nРежим free: справочника нет. lesson.number = null, section/quarter/week = null. lesson.title — точно «${input.topic}». ${chosenType ? `lesson.lessonType — точно «${chosenType}»; этапы и минуты — по requiredStages.` : `Выбери lesson.lessonType строго из ключей requiredStages (${FREE_LESSON_TYPES.join(', ')}) и используй этапы и минуты этого ключа.`} ${input.goal ? 'Цель урока воспроизведи дословно.' : 'Цель урока сформулируй сам.'} Длительность ровно ${duration} минут. Правила про дословную цель и запрет новых понятий из справочника здесь не действуют: новые понятия вводи только при дидактическом основании в рамках темы.`;
  const gateway = createLessonGateway(apiKey);
  let correction = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    const raw = await gateway.stream(buildSystemPrompt(duration) + '\n\n' + SCENARIO_RULES + freeNote, JSON.stringify({ ...context, requiredStages, correction }));
    if (!raw) throw new Error('Пустой ответ генератора');
    let plan: Plan;
    try { const cleaned = raw.replace(/^```(?:json)?\s*|\s*```$/g,'').replace(/\\+(?=(?:frac|dfrac|tfrac|cdot|times|div|left|right|text|operatorname|neq|leq|geq|sqrt|overline|begin|end|\(|\)|\[|\]))/g, '\\\\').replace(/(?<!\\)\\(?!["\\/bfnrtu])/g, '\\\\'); const parsed = JSON.parse(cleaned) as Plan & {plans?: Plan[]}; plan = parsed.plans?.[0] ?? parsed; }
    catch (error) { console.warn('Invalid free response', attempt, String(error)); correction = 'Ответ не был корректным JSON или оборвался. Все обратные слэши в LaTeX должны быть удвоены. Верни один законченный объект.'; continue; }
    if (!plan || typeof plan !== 'object') { correction = 'Верни один объект плана.'; continue; }
    const type = chosenType ?? plan.lesson?.lessonType;
    plan.lesson = { ...(plan.lesson ?? {}), number: 0, title: input.topic, subject: input.subject, grade: input.grade, quarter: 0, week: 0, durationMinutes: plan.lesson?.durationMinutes ?? duration, lessonType: type } as Plan['lesson'];
    if (plan && typeof plan === 'object') plan = JSON.parse(JSON.stringify(plan, (_k, v) => typeof v === 'string' ? v.replace(/^ {2,}(?=\d+\.\s|\*\*)/gm, '').replace(/²/g, '^2').replace(/³/g, '^3') : v)) as Plan;
    const pseudo = { lessonNumber: 0, lessonTopic: input.topic, lessonType: type, goal: input.goal ?? '', keyConcepts: [], newConcepts: [], quarter: 0, week: 0, subject: input.subject, grade: input.grade } as unknown as Lesson;
    const errors = stagesByType[type] ? validateLessonPlan(plan, pseudo, true, duration) : [`Тип урока должен быть одним из: ${FREE_LESSON_TYPES.join(', ')}`];
    if (errors.length === 0) return plan;
    console.warn('Free validation', attempt, errors);
    correction = `Исправь ошибки предыдущей генерации: ${errors.join('; ')}. Повтори генерацию целиком.`;
  }
  throw new Error('Не удалось проверить готовый план');
}
