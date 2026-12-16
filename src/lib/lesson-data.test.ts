import { describe, expect, it } from 'vitest';
import { referenceCatalogs } from '@/data/reference/loaders';
import { digestStorageNumber, hasReference, loadLessons, referenceAvailability } from './lesson-data';
import { stagesByType } from './lesson-plan';
import { COMBINED_LESSON_TYPE } from './lesson-types';

const size = async (subject: string, grade: number) => (await loadLessons(subject, `${grade} класс`)).length;

describe('справочники из загруженных таблиц', () => {
  it('подключены все предметы и классы из таблиц', () => {
    const gradesOf = (subject: string) => Object.keys(referenceAvailability[subject] ?? {}).map(g => Number.parseInt(g, 10)).sort((a, b) => a - b);
    expect(gradesOf('Математика')).toEqual([1, 2, 3, 4, 5, 6]);
    expect(gradesOf('Алгебра')).toEqual([7, 8, 9, 10, 11]);
    expect(gradesOf('Геометрия')).toEqual([7, 8, 9, 10, 11]);
    expect(gradesOf('Вероятность и статистика')).toEqual([7, 8, 9, 10, 11]);
    expect(gradesOf('История')).toEqual([5, 6, 7, 8, 9, 10, 11]);
    expect(gradesOf('Обществознание')).toEqual([9, 10, 11]);
    expect(gradesOf('Русский язык')).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(hasReference('Биология', '8 класс')).toBe(false);
  });
  it('число уроков совпадает с таблицами', async () => {
    expect(await size('Математика', 6)).toBe(170);
    expect(await size('Математика', 1)).toBe(132);
    expect(await size('Алгебра', 10)).toBe(68);
    expect(await size('Геометрия', 11)).toBe(34);
    expect(await size('Вероятность и статистика', 7)).toBe(34);
    expect(await size('История', 5)).toBe(102);
    expect(await size('Обществознание', 10)).toBe(68);
    expect(await size('Русский язык', 6)).toBe(204);
  });
  it('у каждого урока есть тип методики и исходный тип из таблицы', async () => {
    for (const catalog of referenceCatalogs) for (const lesson of await loadLessons(catalog.subject, catalog.grade)) {
      expect(lesson.lessonType in stagesByType || lesson.lessonType === COMBINED_LESSON_TYPE).toBe(true);
      expect(lesson.sourceLessonType).toBeTruthy();
      expect(lesson.lessonTopic && lesson.goal && lesson.keyConcepts.length).toBeTruthy();
    }
  });
  it('истории задач разных курсов не пересекаются, старые ключи сохранены', () => {
    expect(digestStorageNumber('Математика', '6 класс', 12)).toBe(12);
    expect(digestStorageNumber('Алгебра', '7 класс', 12)).toBe(7012);
    const keys = referenceCatalogs.flatMap(c => Array.from({ length: c.count }, (_, i) => digestStorageNumber(c.subject, c.grade, i + 1)));
    expect(new Set(keys).size).toBe(keys.length);
  });
});
