import { lessons } from './lesson-data';
import { stagesByType, validateLessonPlan, type Plan } from './lesson-plan';
import { LESSON_PLAN_SYSTEM_PROMPT, METHODICAL_RULES } from './lesson-prompt.server';
import { createLessonGateway } from './lesson-gateway.server';
import { buildLessonContext, checkAgainstContext, makeDigest } from './lesson-context';
import { loadDigests, saveDigest } from './lesson-digests.server';
import { SCENARIO_RULES, validateScenario } from './scenario-rules.server';

export async function generatePlan(lessonNumber: number): Promise<Plan> {
  const lesson = lessons.find(l => l.lessonNumber === lessonNumber);
  if (!lesson) throw new Error('Урок не найден');
  const index = lessons.indexOf(lesson);
  const seriesNumbers = lessons.filter(l => l.unitTopic === lesson.unitTopic && l.lessonNumber < lesson.lessonNumber).map(l => l.lessonNumber);
  const digests = await loadDigests(seriesNumbers);
  const context = {currentDate: new Date().toISOString().slice(0,10), subject:'Математика', grade:'6 класс', lesson, previousLesson:lessons[index-1] ?? null, previousLesson2:lessons[index-2] ?? null, nextLesson:lessons[index+1] ?? null, nextLesson2:lessons[index+2] ?? null, ...buildLessonContext(lesson, digests)};
  const apiKey = process.env['PENROUTER_API_KEY'];
  if (!apiKey) throw new Error('Сервис генерации временно недоступен');
  const stageSpec = stagesByType[lesson.lessonType];
  if (!stageSpec || stageSpec.minutes.reduce((sum, minutes) => sum + minutes, 0) !== 45) throw new Error('Ошибка настройки времени урока');
  const gateway = createLessonGateway(apiKey);
  let correction = '';
  for (let attempt=0; attempt<2; attempt++) {
    const system = LESSON_PLAN_SYSTEM_PROMPT + '\n' + METHODICAL_RULES + '\n\nДля одного выбранного урока верни только один JSON-объект плана из массива plans раздела 31, без оболочки format/source/plans и без markdown-ограждений. Все обязательные содержательные строки заполни. Названия этапов и минуты точно соответствуют указанному ниже списку. Цель воспроизведи дословно. Не используй HTML. Не придумывай новые понятия. Если тип урока не входит в четыре перечисленных в промпте, следуй дополнительной схеме из входных данных. Каждый урок длится ровно 45 минут: перед ответом сложи durationMinutes всех этапов, сумма обязана быть 45; сумма также должна совпадать с lesson.durationMinutes. Каждую формулу полностью заключай в \\( ... \\) или \\[ ... \\], не оставляй команд LaTeX вне этих границ. В каждом этапе сразу после заголовка «### N. Название» отдельной строкой пиши «**Цель этапа:** …» — одно предложение о том, чего достигают на этапе; затем блоки «**Деятельность учителя**», «**Деятельность учащихся**», «**Результат этапа:**». Действия учащихся описывай так, чтобы их можно было включить в сценарий учителя. Для урока открытия нового знания проблемная ситуация и постановка учебной задачи — два отдельных этапа; примеры с разбором включай в этап открытия нового знания; в самостоятельной работе дай основной вариант, дополнительный вариант повышенной сложности и ответы с пояснениями для самопроверки основного варианта; подсказки при ошибках включай во взаимопроверку; в рефлексии — «Светофор», запись в листе самооценки и указание на домашнее задание. В каждом этапе делай переносы строк перед заголовками и списками Markdown. Верни полноценные конкретные задания, решения и ответы в содержании. Излагай компактно, чтобы закончить JSON без обрыва.';
    const raw = await gateway.stream(system + '\n\n' + SCENARIO_RULES, JSON.stringify({...context, requiredStages:stageSpec, correction}));
    if (!raw) throw new Error('Пустой ответ генератора');
    let plan: Plan;
    let cleaned = '';
    try {
      cleaned = raw.replace(/^```(?:json)?\s*|\s*```$/g,'').replace(/\\+(?=(?:frac|dfrac|tfrac|cdot|times|div|left|right|text|operatorname|neq|leq|geq|sqrt|overline|begin|end|\(|\)|\[|\]))/g, '\\\\').replace(/(?<!\\)\\(?!["\\/bfnrtu])/g, '\\\\');
      const parsed = JSON.parse(cleaned) as Plan & {plans?: Plan[]};
      plan = parsed.plans?.[0] ?? parsed;
    }
    catch (error) { const pos = Number(String(error).match(/position (\d+)/)?.[1]); console.warn('Invalid response', attempt, raw.length, String(error), Number.isFinite(pos) ? cleaned.slice(Math.max(0,pos-50),pos+50) : ''); correction = 'Ответ не был корректным JSON или оборвался. Все обратные слэши в LaTeX должны быть удвоены для корректного JSON. Верни один законченный объект.'; continue; }
    if (plan && typeof plan === 'object') plan.lesson = {...(plan.lesson ?? {}), subject:'Математика', grade:'6 класс', quarter:lesson.quarter, week:lesson.week} as Plan['lesson'];
    if (plan && typeof plan === 'object') plan = JSON.parse(JSON.stringify(plan, (_k, v) => typeof v === 'string' ? v.replace(/^ {2,}(?=\d+\.\s|\*\*)/gm, '').replace(/²/g, '^2').replace(/³/g, '^3') : v)) as Plan;
    const errors = [...validateLessonPlan(plan,lesson), ...checkAgainstContext(plan, lesson, digests), ...validateScenario(plan)];
    if (errors.length === 0) { await saveDigest(makeDigest(plan, lesson.lessonNumber)); return plan; }
    console.warn('Validation', attempt, errors);
    if (errors.some(e => e.startsWith('Урок 39:'))) console.warn('Scenario diagnostic', plan.lessonStages[6]?.content);
    correction = `Исправь ошибки предыдущей генерации: ${errors.join('; ')}. Повтори генерацию целиком.`;
  }
  throw new Error('Не удалось проверить готовый план');
}
