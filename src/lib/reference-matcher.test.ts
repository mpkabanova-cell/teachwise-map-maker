import { expect, it } from 'vitest';
import { getLessons } from './lesson-data';
import { matchReference } from './reference-matcher';

const math = getLessons('Математика', '6 класс');

it('finds the reference row for a topic worded in other word forms', () => {
  const row = math.find(l => l.lessonNumber === 39)!;
  const reworded = row.lessonTopic.split(' ').reverse().join(' ');
  expect(matchReference(reworded, math)?.lessonTopic).toBe(row.lessonTopic);
});
it('returns nothing for a topic the programme does not cover', () => {
  expect(matchReference('Строение и работа сердца', math)).toBeNull();
  expect(matchReference('и на', math)).toBeNull();
});
