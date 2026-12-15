import type { Lesson } from './lesson-data';

const STOP = new Set(['для', 'при', 'или', 'как', 'что', 'это', 'над', 'под', 'без', 'его', 'урок', 'тема', 'темы', 'задач', 'задачи', 'решение', 'понятие']);
const tokens = (text: string) => [...new Set(text.toLocaleLowerCase('ru').replace(/ё/g, 'е').split(/[^a-zа-я0-9]+/).filter(w => w.length > 2 && !STOP.has(w)))];
/** Russian word forms differ mostly in endings, so two words match when they share all but the last two letters. */
const sameWord = (a: string, b: string) => {
  let common = 0;
  while (common < a.length && common < b.length && a[common] === b[common]) common++;
  return common >= Math.max(3, Math.min(a.length, b.length) - 2);
};
const shared = (query: string[], row: string[]) => query.filter(q => row.some(r => sameWord(q, r))).length;

/**
 * Finds the reference row closest to a teacher's own topic (case 2 of the creation scenarios).
 * Lexical only: the row is passed to the model as orientation, never as the lesson's parameters.
 */
export function matchReference(topic: string, lessons: Lesson[]): Lesson | null {
  const query = tokens(topic);
  if (!query.length) return null;
  let best: { lesson: Lesson; score: number } | null = null;
  for (const lesson of lessons) {
    const title = tokens(lesson.lessonTopic);
    if (!title.length) continue;
    const inTitle = shared(query, title);
    const dice = (2 * inTitle) / (query.length + title.length);
    // A topic worded differently from the row can still be covered by the row's concepts.
    const wide = inTitle ? shared(query, [...title, ...tokens([...lesson.keyConcepts, ...lesson.newConcepts].join(' '))]) / query.length : 0;
    const score = Math.max(dice, wide >= 0.75 ? wide * 0.7 : 0);
    if (score >= 0.5 && (!best || score > best.score)) best = { lesson, score };
  }
  return best?.lesson ?? null;
}
