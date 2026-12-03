/** «Мои уроки»: the teacher's classes and created lessons, kept beside the plan drafts in browser storage. */
export type MyLesson = {
  /** Plan draft id. */
  id: string;
  subject: string;
  grade: string;
  title: string;
  /** Reference lesson number when the topic came from the thematic plan. */
  lessonNumber?: number | undefined;
  /** Teacher's own topic placed after this thematic-plan lesson. */
  afterLessonNumber?: number | undefined;
  createdAt: number;
};
export type MyLessonsStore = { lessons: MyLesson[]; last?: { subject: string; grade: string } | undefined };

const KEY = 'my-lessons-v1';

export function loadMyLessons(): MyLessonsStore {
  try { const raw = localStorage.getItem(KEY); if (raw) { const s = JSON.parse(raw) as MyLessonsStore; if (Array.isArray(s.lessons)) return s; } } catch { /* ignore */ }
  return { lessons: [] };
}
export function saveMyLessons(store: MyLessonsStore) {
  try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* ignore */ }
}
/** A class is created automatically for each parallel the teacher works with: parallel number + «А». */
export function className(grade: string): string {
  return `${Number.parseInt(grade, 10) || ''}А`;
}
export function upsertLesson(store: MyLessonsStore, lesson: MyLesson): MyLessonsStore {
  const lessons = store.lessons.some(l => l.id === lesson.id) ? store.lessons.map(l => l.id === lesson.id ? { ...l, ...lesson, createdAt: l.createdAt } : l) : [...store.lessons, lesson];
  return { lessons, last: { subject: lesson.subject, grade: lesson.grade } };
}
export function removeLesson(store: MyLessonsStore, id: string): MyLessonsStore {
  return { ...store, lessons: store.lessons.filter(l => l.id !== id) };
}
/** Classes (parallels) with lessons, and subjects within one class, in creation order. */
export function myGrades(store: MyLessonsStore): string[] { return [...new Set(store.lessons.map(l => l.grade))]; }
export function mySubjects(store: MyLessonsStore, grade: string): string[] { return [...new Set(store.lessons.filter(l => l.grade === grade).map(l => l.subject))]; }
