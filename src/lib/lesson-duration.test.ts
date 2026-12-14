import { describe, expect, it } from 'vitest';
import { LESSON_DURATIONS, scaleStageMinutes, stageSpecFor, stagesByType } from './lesson-plan';
import { lessonTypeKey, lessonTypeLabel } from './lesson-types';

describe('lesson duration chosen by the teacher', () => {
  it('uses the eight-stage schema for new knowledge at 45 minutes', () => {
    expect(stageSpecFor('урок открытия нового знания', 45)).toEqual({
      names: ['Мотивация к учебной деятельности', 'Актуализация знаний', 'Создание проблемной ситуации', 'Постановка учебной задачи', 'Открытие нового знания', 'Первичное закрепление', 'Самостоятельная работа с самопроверкой', 'Рефлексия учебной деятельности'],
      minutes: [3, 5, 4, 2, 12, 7, 7, 5],
    });
  });
  it('maps legacy application lessons to practice and gives control five stages', () => {
    expect(stageSpecFor('урок применения знаний')?.names).toEqual(stageSpecFor('Закрепление и применение')?.names);
    expect(stageSpecFor('урок контроля')?.minutes).toEqual([3, 5, 30, 4, 3]);
    expect(stageSpecFor('Мотивация и организация учебной деятельности')?.names).toHaveLength(3);
    expect(stageSpecFor('Анализ результатов и корректировка')?.names).toHaveLength(4);
  });
  it('makes every stage schema sum exactly to each selectable duration, with no empty stage', () => {
    for (const type of Object.keys(stagesByType)) for (const total of LESSON_DURATIONS) {
      const minutes = stageSpecFor(type, total)!.minutes;
      expect(minutes.reduce((s, m) => s + m, 0)).toBe(total);
      expect(Math.min(...minutes)).toBeGreaterThanOrEqual(1);
    }
  });
  it('scales proportionally', () => {
    expect(scaleStageMinutes([3, 5, 30, 4, 3], 90)).toEqual([6, 10, 60, 8, 6]);
  });
  it('keeps canonical free-mode types through the dialog mapping', () => {
    const key = lessonTypeKey('Изучение нового');
    expect(key).toBe('Изучение и освоение нового');
    expect(lessonTypeLabel(key)).toBe('Изучение нового');
    expect(stageSpecFor(key!)).toBeDefined();
  });
});
