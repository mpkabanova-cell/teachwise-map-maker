import { expect, it } from 'vitest';
import { getLessons } from './lesson-data';
import { buildLessonContext, checkAgainstContext } from './lesson-context';
import type { Plan } from './lesson-plan';

const plan = (text: string): Plan => ({
  lesson: { number: 1, title: 'Т', subject: 'Математика', grade: '6 класс', section: 'С', lessonType: 'урок открытия нового знания', durationMinutes: 45, quarter: 1, week: 1 },
  goal: { content: '' }, objectives: { content: '' }, plannedResults: { title: '', table: '' }, keyConcepts: { title: '', table: '' }, prerequisites: { title: '', content: '' },
  lessonStages: [{ id: 's1', durationMinutes: 45, content: text }], lessonContent: { title: '', content: '' }, homework: { content: '' },
});

it('правила контекста одинаковы для всех справочников: будущие понятия считаются одним способом и не отклоняют план', () => {
  for (const [subject, grade] of [['Математика', '6 класс'], ['Алгебра', '7 класс']] as const) {
    const lessons = getLessons(subject, grade);
    const first = lessons[0]!;
    const future = new Set(lessons.slice(1).flatMap(l => l.newConcepts));
    const forbidden = buildLessonContext(first, []).forbiddenConcepts;
    expect(forbidden.length).toBeGreaterThan(0);
    expect(forbidden.every(c => future.has(c) && /\s/.test(c))).toBe(true);
    expect(checkAgainstContext(plan(`Обсуждаем: ${forbidden[0]}, пропорция, квадратный корень`), first, [])).toEqual([]);
  }
});
