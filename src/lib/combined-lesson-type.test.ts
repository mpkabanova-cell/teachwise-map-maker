import { describe, expect, it } from 'vitest';
import type { Lesson } from './lesson-data';
import { stageSpecFor, validateLessonPlan, type Plan } from './lesson-plan';
import { COMBINED_LESSON_TYPE, LESSON_TYPE_OPTIONS, lessonTypeKey, lessonTypeLabel } from './lesson-types';

const combinedLesson = {
  lessonNumber: 0, lessonTopic: 'Сложение и вычитание дробей с разными знаменателями',
  lessonType: COMBINED_LESSON_TYPE, goal: '', keyConcepts: [], newConcepts: [],
  quarter: 0, week: 0, subject: 'Математика', grade: '6 класс',
} as unknown as Lesson;

const stage = (n: number, title: string, minutes: number) => ({
  id: `stage-${n}`, durationMinutes: minutes,
  content: `### ${n}. ${title}\n**Цель этапа:** проверить понимание способа.\n**Деятельность учителя**\nОрганизует работу и поясняет способ.\n**Деятельность учащихся**\nВыполняют задания и проверяют результат.\n**Результат этапа:** большинство даёт верные ответы.\n**Материалы:**\nРабочий лист`,
});

const planWith = (stages: Plan['lessonStages']): Plan => ({
  lesson: { number: 0, title: combinedLesson.lessonTopic, subject: 'Математика', grade: '6 класс', section: '', lessonType: COMBINED_LESSON_TYPE, durationMinutes: 45, quarter: 0, week: 0 },
  goal: { content: 'Научиться складывать дроби с разными знаменателями.' },
  objectives: { content: 'Задачи урока: закрепить способ сложения дробей.' },
  plannedResults: { title: 'Планируемые результаты', table: '| Предметные | Складывать и вычитать дроби |' },
  keyConcepts: { title: 'Основные понятия', table: '| Основные понятия | Дробь |\n| Новые понятия | — |' },
  prerequisites: { title: 'Опорные знания и умения', content: 'Основное свойство дроби.' },
  lessonStages: stages,
  lessonContent: { title: 'Содержание урока', content: 'Содержание распределено по этапам урока.' },
  homework: { content: '' },
});

describe('combined lesson type', () => {
  it('is offered in the type choice and maps onto the methodology key', () => {
    expect(LESSON_TYPE_OPTIONS.some(o => o.label === 'Комбинированный' && o.key === COMBINED_LESSON_TYPE)).toBe(true);
    expect(lessonTypeKey('Комбинированный')).toBe(COMBINED_LESSON_TYPE);
    expect(lessonTypeLabel(COMBINED_LESSON_TYPE)).toBe('Комбинированный');
  });

  it('accepts a composed three-stage plan whose minutes total the lesson duration', () => {
    const plan = planWith([stage(1, 'Постановка задачи и актуализация', 8), stage(2, 'Освоение и применение способа', 32), stage(3, 'Самостоятельная работа и итоги', 5)]);
    expect(validateLessonPlan(plan, combinedLesson, true, 45)).toEqual([]);
  });

  it('rejects a combined plan with too few stages', () => {
    const plan = planWith([stage(1, 'Постановка задачи и актуализация', 10), stage(2, 'Освоение и применение способа', 35)]);
    expect(validateLessonPlan(plan, combinedLesson, true, 45)).toContain('Комбинированный урок должен состоять из 3–8 этапов');
  });

  it('rejects a combined plan whose stage minutes do not total the duration', () => {
    const plan = planWith([stage(1, 'Постановка задачи и актуализация', 8), stage(2, 'Освоение и применение способа', 30), stage(3, 'Самостоятельная работа и итоги', 5)]);
    expect(validateLessonPlan(plan, combinedLesson, true, 45)).toContain('Сумма времени этапов должна быть ровно 45 минут');
  });

  it('has no fixed stage schema in the new methodology but keeps the old one', () => {
    expect(stageSpecFor(COMBINED_LESSON_TYPE, 45)).toBeUndefined();
    expect(stageSpecFor(COMBINED_LESSON_TYPE, 45, 'old')?.names).toHaveLength(6);
  });

  it('accepts up to eight composed stages and rejects more', () => {
    const eight = Array.from({ length: 8 }, (_, i) => stage(i + 1, `Этап работы ${i + 1}`, i === 0 ? 10 : 5));
    expect(validateLessonPlan(planWith(eight), combinedLesson, true, 45)).toEqual([]);
    const nine = Array.from({ length: 9 }, (_, i) => stage(i + 1, `Этап работы ${i + 1}`, 5));
    expect(validateLessonPlan(planWith(nine), combinedLesson, true, 45)).toContain('Комбинированный урок должен состоять из 3–8 этапов');
  });
});
