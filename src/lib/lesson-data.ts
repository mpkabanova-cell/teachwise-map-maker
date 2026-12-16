import { referenceCatalogs, type ReferenceRow } from '@/data/reference/loaders';

export type Lesson = Omit<ReferenceRow, 'sourceLessonType'> & { subject: string; grade: string; sourceLessonType?: string };
const catalogKey = (subject: string, grade: string) => `${subject}|${grade}`;
const catalogIndex = new Map(referenceCatalogs.map(c => [catalogKey(c.subject, c.grade), c]));
const loaded = new Map<string, Lesson[]>();
const pending = new Map<string, Promise<Lesson[]>>();
const EMPTY: Lesson[] = [];
export function hasReference(subject: string, grade: string) { return catalogIndex.has(catalogKey(subject, grade)); }
/** Number of lessons in a reference, known without loading it. */
export function referenceSize(subject: string, grade: string) { return catalogIndex.get(catalogKey(subject, grade))?.count ?? 0; }
/** References are large, so each subject/grade is fetched only when it is first needed. */
export function loadLessons(subject: string, grade: string): Promise<Lesson[]> {
  const key = catalogKey(subject, grade);
  const entry = catalogIndex.get(key);
  if (!entry) return Promise.resolve(EMPTY);
  let promise = pending.get(key);
  if (!promise) {
    promise = entry.load().then(rows => { const lessons = rows.map(row => ({ ...row, subject, grade })); loaded.set(key, lessons); return lessons; });
    promise.catch(() => pending.delete(key));
    pending.set(key, promise);
  }
  return promise;
}
/** Synchronous view of an already loaded reference; empty until `loadLessons` resolves. */
export function getLessons(subject = 'Математика', grade = '6 класс'): Lesson[] { return loaded.get(catalogKey(subject, grade)) ?? EMPTY; }
export function findLesson(subject: string, grade: string, number: number) { return getLessons(subject, grade).find(l => l.lessonNumber === number); }
export function lessonPlanId(subject: string, grade: string, number: number) {
  return subject === 'Математика' && grade === '6 класс' ? `lesson-${number}` : `lesson-${subject}-${grade}-${number}`;
}
/** Subjects added after the digest table existed; their keys start above every legacy key. */
const DIGEST_SUBJECT_CODES: Record<string, number> = { 'Математика': 1, 'Геометрия': 2, 'Вероятность и статистика': 3, 'История': 4, 'Обществознание': 5, 'Русский язык': 6 };
/** The digest primary key is numeric: legacy keys for mathematics 6 and algebra, a disjoint range per other course. */
export function digestStorageNumber(subject: string, grade: string, number: number) {
  const gradeNumber = Number.parseInt(grade, 10);
  if (subject === 'Алгебра') return gradeNumber * 1000 + number;
  if (subject === 'Математика' && gradeNumber === 6) return number;
  return (DIGEST_SUBJECT_CODES[subject] ?? 9) * 100000 + gradeNumber * 1000 + number;
}
export function lessonDisplayTitle(lesson: Lesson): string {
  if (lesson.subject === 'Математика' && lesson.grade === '6 класс' && lesson.lessonNumber === 39) return 'Сложение смешанных чисел';
  return lesson.lessonType === 'урок контроля' && !/[«"]/.test(lesson.lessonTopic)
    ? `${lesson.lessonTopic} «${lesson.unitTopic}»`
    : lesson.lessonTopic;
}
export const subjects = [
  'Алгебра','Алгебра и начала математического анализа','Астрономия','Английский язык','Биология','Вероятность и статистика','География','Геометрия','Духовно-нравственная культура России (ДНК России)','Изобразительное искусство','Искусственный интеллект и информационная безопасность','Информатика','Испанский язык','История','Китайский язык','Литература','Литературное чтение','Литературное чтение на родном языке','Математика','Музыка','Немецкий язык','Основы безопасности и защиты Родины (ОБЗР)','Основы религиозных культур и светской этики (ОРКСЭ)','Обществознание','Окружающий мир','Право','Русский язык','Труд (технология)','Физика','Физическая культура','Французский язык','Экология','Экономика'
];
export const grades = Array.from({length: 11}, (_, i) => `${i + 1} класс`);
export const referenceAvailability: Record<string, Record<string, boolean>> = {};
for (const c of referenceCatalogs) (referenceAvailability[c.subject] ??= {})[c.grade] = true;
export const schoolCalendar = {
  schoolYear: '2026/2027', startDate: '2026-09-01', endDate: '2027-05-26', lessonsPerWeek: 5, maximumLessons: 170,
  vacations: [
    {start: '2026-10-26', end: '2026-11-03', grade: 'all'},
    {start: '2026-12-31', end: '2027-01-10', grade: 'all'},
    {start: '2027-02-15', end: '2027-02-21', grade: '1 класс'},
    {start: '2027-03-27', end: '2027-04-04', grade: 'all'},
    {start: '2027-05-27', end: '2027-08-31', grade: 'all'},
  ],
};
const day = 86400000;
const utc = (s: string) => { const [y=2026,m=1,d=1] = s.split('-').map(Number); return Date.UTC(y,m-1,d); };
export function academicPosition(date: Date, grade = '6 класс', subject = 'Математика') {
  const today = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const start = utc(schoolCalendar.startDate);
  const end = utc(schoolCalendar.endDate);
  const onVacation = (timestamp: number) => schoolCalendar.vacations.some(v =>
    (v.grade === 'all' || v.grade === grade) && timestamp >= utc(v.start) && timestamp <= utc(v.end));
  const isSchoolDay = (timestamp: number) => {
    const weekday = new Date(timestamp).getUTCDay();
    return weekday >= 1 && weekday <= 5 && !onVacation(timestamp);
  };
  let taught = 0;
  for (let cursor = start; cursor <= Math.min(today, end); cursor += day) {
    if (isSchoolDay(cursor)) taught++;
  }
  const maximum = referenceSize(subject, grade) || schoolCalendar.maximumLessons;
  // Weekly load follows the course size over the 34 teaching weeks.
  const load = Math.max(1, Math.round(maximum / 34));
  const expectedLesson = Math.max(1, Math.min(maximum, Math.floor(taught * load / 5)));
  const week = Math.max(1, Math.min(34, Math.ceil(taught / 5)));
  return { week, expectedLesson, isVacation: onVacation(today), isSchoolDay: today >= start && today <= end && isSchoolDay(today) && taught * load / 5 <= maximum };
}
export function rankLessonsByCurrentDate(date: Date, grade = '6 класс', subject = 'Математика') {
  const {week, expectedLesson, isVacation, isSchoolDay} = academicPosition(date, grade, subject);
  const reference = getLessons(subject, grade);
  const current = isVacation ? [] : reference.filter(l => l.week === week).sort((a,b) => a.lessonNumber-b.lessonNumber);
  return {
    current,
    all: [...reference].sort((a,b) => a.lessonNumber-b.lessonNumber),
    week, expectedLesson, isVacation, isSchoolDay,
  };
}
