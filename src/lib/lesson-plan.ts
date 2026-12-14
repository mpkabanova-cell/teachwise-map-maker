import { lessonDisplayTitle, findLesson, type Lesson } from './lesson-data';
import katex from 'katex';
import { legacyStagesByType } from './legacy-stage-schemas';
import { COMBINED_LESSON_TYPE } from './lesson-types';
import type { PromptVersion } from './prompt-versions';

export type Stage = { id: string; durationMinutes: number; content: string };
export type Plan = {
  lesson: { number: number; title: string; subject: string; grade: string; section: string; lessonType: string; durationMinutes: number; quarter: number; week: number };
  goal: {content: string}; objectives: {content: string}; plannedResults: {title: string; table: string}; keyConcepts: {title: string; table: string}; prerequisites: {title: string; content: string}; lessonStages: Stage[]; lessonContent: {title: string; content: string}; homework: {content: string};
};

type StageSchema = { names: string[]; minutes: number[] };
const motivation: StageSchema = { names: ['Мотивация', 'Постановка целей и учебных задач', 'Планирование деятельности'], minutes: [10, 15, 20] };
const learning: StageSchema = { names: ['Мотивация к учебной деятельности', 'Актуализация знаний', 'Создание проблемной ситуации', 'Постановка учебной задачи', 'Открытие нового знания', 'Первичное закрепление', 'Самостоятельная работа с самопроверкой', 'Рефлексия учебной деятельности'], minutes: [3, 5, 4, 2, 12, 7, 7, 5] };
const practice: StageSchema = { names: ['Мотивация и постановка цели', 'Актуализация изученного', 'Выявление затруднений', 'Тренировка и коррекция', 'Самостоятельная работа', 'Применение знаний в усложнённой ситуации', 'Самопроверка и оценка результата', 'Подведение итогов и рефлексия'], minutes: [3, 5, 5, 8, 10, 7, 4, 3] };
const generalization: StageSchema = { names: ['Мотивация и постановка цели', 'Актуализация необходимых знаний и способов действий', 'Планирование деятельности', 'Применение знаний в знакомой ситуации', 'Применение знаний в изменённой ситуации', 'Самостоятельная работа', 'Проверка и обобщение способов действий', 'Подведение итогов и рефлексия'], minutes: [3, 5, 5, 7, 8, 9, 5, 3] };
const control: StageSchema = { names: ['Мотивация и постановка цели', 'Инструктаж и организация деятельности', 'Самостоятельное выполнение контрольной работы', 'Самопроверка полноты выполнения', 'Подведение итогов и рефлексия'], minutes: [3, 5, 30, 4, 3] };
const correction: StageSchema = { names: ['Возвращение к целям и ожидаемым результатам', 'Анализ результатов работы', 'Корректировка и определение дальнейших действий', 'Подведение итогов и рефлексия'], minutes: [5, 12, 23, 5] };
/** Titles the methodology allows in place of a schema title (oral, practical or project control). */
const STAGE_TITLE_ALTERNATIVES: Record<string, string[]> = { 'Самостоятельное выполнение контрольной работы': ['Выполнение или представление работы'] };
/** A combined lesson composes its own sequence from two or more types. */
export const COMBINED_STAGE_RANGE = { min: 3, max: 8 } as const;

/** Section 4 of the current methodology; legacy catalog names are aliases only. */
export const stagesByType: Record<string, StageSchema> = {
  'Мотивация и организация учебной деятельности': motivation,
  'Изучение и освоение нового': learning,
  'Закрепление и применение': practice,
  'Систематизация и обобщение': generalization,
  'Контроль и оценивание результатов': control,
  'Анализ результатов и корректировка': correction,
  'урок открытия нового знания': learning,
  'урок закрепления знаний': practice,
  'урок применения знаний': practice,
  'урок систематизации и обобщения': generalization,
  'урок систематизации и обобщения знаний': generalization,
  'урок контроля': control,
  'урок коррекции знаний': correction,
};
/** Durations a teacher can choose in «Создание урока». */
export const LESSON_DURATIONS = [35, 40, 45, 60, 90, 120] as const;
export const DEFAULT_DURATION = 45;
/** Scales the 45-minute stage schema to the chosen duration (largest remainder, at least 1 minute per stage); the result always sums to `total`. */
export function scaleStageMinutes(minutes: number[], total: number): number[] {
  const base = minutes.reduce((s, m) => s + m, 0);
  if (!base || total === base) return [...minutes];
  const raw = minutes.map(m => (m * total) / base);
  const out = raw.map(r => Math.max(1, Math.floor(r)));
  let diff = total - out.reduce((s, m) => s + m, 0);
  const order = raw.map((r, i) => ({ i, frac: r - Math.floor(r) })).sort((a, b) => b.frac - a.frac);
  for (let k = 0; diff > 0; k = (k + 1) % order.length, diff--) out[order[k]!.i]! += 1;
  for (let k = 0; diff < 0; k = (k + 1) % order.length) { const i = order[order.length - 1 - k]!.i; if (out[i]! > 1) { out[i]! -= 1; diff++; } }
  return out;
}
export function stageSpecFor(type: string, total = DEFAULT_DURATION, version: PromptVersion = 'v0712'): StageSchema | undefined {
  const spec = (version === 'old' ? legacyStagesByType : stagesByType)[type];
  return spec && { names: [...spec.names], minutes: scaleStageMinutes(spec.minutes, total) };
}
export function validateLessonPlan(p: Plan, lesson: Lesson, free = false, duration: number = DEFAULT_DURATION, version: PromptVersion = 'v0712'): string[] {
  const errors: string[] = [];
  if (!p || !p.lesson) return ['Нет структуры плана'];
  if (p.lesson.number !== lesson.lessonNumber || p.lesson.title !== lesson.lessonTopic) errors.push('Номер или тема не совпадает со справочником');
  if (p.lesson.lessonType !== lesson.lessonType) errors.push('Тип урока не совпадает со справочником');
  if (p.lesson.durationMinutes !== duration) errors.push(`Длительность урока должна быть ${duration} минут`);
  // A combined lesson has no fixed stage list: the model composes it from two or more types.
  const current = version !== 'old';
  const combined = version !== 'old' && lesson.lessonType === COMBINED_LESSON_TYPE;
  const schema = combined ? undefined : stageSpecFor(lesson.lessonType, duration, version);
  const stageCountOk = combined
    ? Array.isArray(p.lessonStages) && p.lessonStages.length >= COMBINED_STAGE_RANGE.min && p.lessonStages.length <= COMBINED_STAGE_RANGE.max
    : Boolean(schema) && Array.isArray(p.lessonStages) && p.lessonStages.length === schema!.names.length;
  if (!stageCountOk) errors.push(combined ? `Комбинированный урок должен состоять из ${COMBINED_STAGE_RANGE.min}–${COMBINED_STAGE_RANGE.max} этапов` : 'Неверное число этапов');
  else {
    p.lessonStages.forEach((stage, i) => {
      const content = stage.content ?? '';
      const minutesValid = Number.isInteger(stage.durationMinutes) && stage.durationMinutes > 0;
      if (combined) {
        if (!new RegExp(`### ${i + 1}\\. \\S`).test(content)) errors.push(`Неверное название этапа ${i + 1}`);
        if (!minutesValid) errors.push(`Неверная длительность этапа ${i + 1}`);
      } else {
        if (![schema!.names[i]!, ...(current ? STAGE_TITLE_ALTERNATIVES[schema!.names[i]!] ?? [] : [])].some(name => content.includes(`### ${i + 1}. ${name}`))) errors.push(`Неверное название этапа ${i + 1}`);
        if (!minutesValid || stage.durationMinutes !== schema!.minutes[i]) errors.push(`Неверная длительность этапа ${i + 1}`);
      }
      if (!/^\*\*Цель этапа:\*\*\s*\S/m.test(content)) errors.push(`Нет цели этапа ${i + 1}`);
      if (!/^\*\*Деятельность учителя\*\*\s*\n\s*\S/m.test(content)) errors.push(`Нет деятельности учителя в этапе ${i + 1}`);
      if (!/^\*\*Деятельность учащихся\*\*\s*\n\s*\S/m.test(content)) errors.push(`Нет деятельности учащихся в этапе ${i + 1}`);
      if (!/^\*\*Результат этапа:\*\*\s*\S/m.test(content)) errors.push(`Нет проверяемого результата этапа ${i + 1}`);
      if (version !== 'old' && !/^\*\*Материалы:\*\*\s*\n?\s*\S/m.test(content)) errors.push(`Нет материалов этапа ${i + 1}`);
      const order = ['**Цель этапа:**', '**Деятельность учителя**', '**Деятельность учащихся**', '**Результат этапа:**', ...(version === 'old' ? [] : ['**Материалы:**'])].map(label => content.indexOf(label));
      if (order.some((position, index) => position < 0 || (index > 0 && position <= order[index - 1]!))) errors.push(`Нарушен порядок полей этапа ${i + 1}`);
    });
    if (p.lessonStages.reduce((sum, stage) => sum + stage.durationMinutes, 0) !== duration) errors.push(`Сумма времени этапов должна быть ровно ${duration} минут`);
  }
  // The current methodology lets the model adapt the reference goal to the chosen duration and wishes.
  if (current ? !p.goal?.content?.trim() : !p.goal?.content?.includes(lesson.goal)) errors.push(current ? 'Нет цели урока' : 'Цель не совпадает со справочником');
  if (p.lesson.subject !== lesson.subject || p.lesson.grade !== lesson.grade || Number(p.lesson.quarter) !== lesson.quarter || Number(p.lesson.week) !== lesson.week) errors.push('Метаданные урока не совпадают со справочником');
  if (p.lessonContent?.content !== 'Содержание распределено по этапам урока.') errors.push('Содержание урока должно быть распределено по этапам без повторов');
  if (p.homework?.content !== '') errors.push('Домашнее задание должно находиться в заключительном этапе');
  if (!p.objectives?.content || !p.plannedResults?.table || !p.keyConcepts?.table || (!current && !p.prerequisites?.content)) errors.push('Не хватает обязательных разделов');
  // The current contract returns one concepts array, so the reference split is not enforced.
  if (!current && p.keyConcepts?.table && (!p.keyConcepts.table.includes('Основные понятия') || !p.keyConcepts.table.includes('Новые понятия') || lesson.keyConcepts.some(c => !p.keyConcepts.table.toLocaleLowerCase('ru').includes(c.toLocaleLowerCase('ru'))) || lesson.newConcepts.some(c => !p.keyConcepts.table.toLocaleLowerCase('ru').includes(c.toLocaleLowerCase('ru'))))) errors.push('Понятия не соответствуют справочнику');
  if (p.plannedResults?.table && !p.plannedResults.table.includes('Предметные')) errors.push('Нет предметных результатов');
  const all = JSON.stringify(p);
  if (/<\/?[a-z][^>]*>/i.test(all)) errors.push('HTML запрещён');
  if (/\b\d+\/\d+\b/.test(all)) errors.push('Дроби нужно записывать через LaTeX');
  if ('reflection' in p) errors.push('Отдельная рефлексия запрещена');
  if (!current && !free && lesson.newConcepts.length === 0 && p.keyConcepts?.table && !p.keyConcepts.table.includes('—')) errors.push('Новые понятия должны быть пустыми');
  const markdown = planToMarkdown(p);
  const mathParts = [...markdown.matchAll(/\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]|\$\$([\s\S]*?)\$\$|(?<!\$)\$([^$\n]+)\$(?!\$)/g)];
  let outsideMath = markdown;
  for (const match of [...mathParts].reverse()) outsideMath = outsideMath.slice(0, match.index) + ' '.repeat(match[0].length) + outsideMath.slice(match.index + match[0].length);
  if (/\\(?:frac|dfrac|tfrac|cdot|times|div|operatorname|sqrt|left|right|text|begin|end)\b|(?<!\$)\$(?!\$)|\\[()[\]]/.test(outsideMath)) errors.push('Математические формулы вне LaTeX-разметки');
  if (mathParts.some(match => {
    try { katex.renderToString(match[1] ?? match[2] ?? match[3] ?? match[4] ?? '', { throwOnError: true }); return false; }
    catch { return true; }
  })) errors.push('Некорректная математическая формула');
  return errors;
}
/** Keeps Markdown structure intact: display formulas become one-line blocks; ones inside a list/text line become inline. */
export function normalizeMarkdown(text: string) {
  return text.replace(/\r\n/g, '\n')
    .replace(/(^|\n)([^\n]*?\S[^\n]*?)\\\[\s*([\s\S]*?)\s*\\\]/g, (_m, start: string, before: string, math: string) => `${start}${before}\\(${math.replace(/\s*\n\s*/g, ' ')}\\)`)
    .replace(/\\\[\s*([\s\S]*?)\s*\\\]/g, (_m, math: string) => `\n\n\\[${math.replace(/\s*\n\s*/g, ' ')}\\]\n\n`)
    .replace(/\n{3,}/g, '\n\n').trim();
}
export function planToMarkdown(p: Plan) {
  const referenceLesson = findLesson(p.lesson.subject, p.lesson.grade, p.lesson.number);
  const title = referenceLesson ? lessonDisplayTitle(referenceLesson) : p.lesson.title;
  return [`# Урок ${p.lesson.number}. ${title}`,`**${p.lesson.subject} · ${p.lesson.grade} · ${p.lesson.lessonType} · ${p.lesson.durationMinutes} мин · ${p.lesson.quarter} четверть · ${p.lesson.week} неделя**`,p.goal.content,p.objectives.content,p.plannedResults.title,p.plannedResults.table,p.keyConcepts.title,p.keyConcepts.table,p.prerequisites.title,p.prerequisites.content,'## Ход урока',...p.lessonStages.map(s => `${s.content}\n\n*${s.durationMinutes} мин*`),p.lessonContent.title,p.lessonContent.content,p.homework.content].map(normalizeMarkdown).join('\n\n');
}
