import { useEffect, useState } from 'react';
import { getLessons, hasReference, loadLessons, type Lesson } from '@/lib/lesson-data';

const NONE: Lesson[] = [];
/** The thematic plan of a subject and grade; empty while it loads or when the course has none. */
export function useLessons(subject: string | undefined, grade: string | undefined): Lesson[] {
  const [, refresh] = useState(0);
  useEffect(() => {
    if (!subject || !grade || !hasReference(subject, grade) || getLessons(subject, grade).length) return;
    let current = true;
    void loadLessons(subject, grade).then(() => { if (current) refresh(n => n + 1); }, () => undefined);
    return () => { current = false; };
  }, [subject, grade]);
  return subject && grade ? getLessons(subject, grade) : NONE;
}
