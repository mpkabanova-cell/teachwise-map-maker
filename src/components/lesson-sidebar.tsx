import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Plus, Search, X } from 'lucide-react';
import { DsDropdown } from '@/components/ds-controls';
import { getLessons, lessonDisplayTitle, type Lesson } from '@/lib/lesson-data';
import { className as classLabel, myGrades, mySubjects, type MyLesson, type MyLessonsStore } from '@/lib/my-lessons';

type Props = {
  store: MyLessonsStore; subject: string | undefined; grade: string | undefined;
  onSubject: (v: string) => void; onGrade: (v: string) => void;
  selectedId: string | undefined; isPrepared: (id: string) => boolean; planIdOf: (l: Lesson) => string;
  onPickReference: (lesson: Lesson) => void; onPickMine: (lesson: MyLesson) => void; onCreate: () => void;
};

const hoursWord = (n: number) => { const d = n % 10, h = n % 100; return d === 1 && h !== 11 ? 'час' : d >= 2 && d <= 4 && (h < 12 || h > 14) ? 'часа' : 'часов'; };
type Row = { kind: 'ref'; lesson: Lesson; id: string } | { kind: 'mine'; lesson: MyLesson; id: string };

/** «Lessons Wrapper»: the teacher's lessons of one class and subject, grouped by the thematic plan when it exists. */
export function LessonSidebar({ store, subject, grade, onSubject, onGrade, selectedId, isPrepared, planIdOf, onPickReference, onPickMine, onCreate }: Props) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const reference = useMemo(() => subject && grade ? getLessons(subject, grade) : [], [subject, grade]);
  const mine = store.lessons.filter(l => l.subject === subject && l.grade === grade);
  const custom = mine.filter(l => l.lessonNumber === undefined);
  const units = useMemo(() => {
    const map = new Map<string, { rows: Row[]; hours: number }>();
    for (const l of reference) {
      const unit = map.get(l.unitTopic) ?? { rows: [], hours: 0 };
      unit.rows.push({ kind: 'ref', lesson: l, id: planIdOf(l) }); unit.hours += l.hours || 1;
      for (const c of custom.filter(c => c.afterLessonNumber === l.lessonNumber)) unit.rows.push({ kind: 'mine', lesson: c, id: c.id });
      map.set(l.unitTopic, unit);
    }
    return [...map.entries()].map(([name, u]) => ({ name, ...u }));
  }, [reference, custom, planIdOf]);
  const grades = myGrades(store); const subjects = grade ? mySubjects(store, grade) : [];
  const q = query.trim().toLocaleLowerCase('ru');
  const titleOf = (r: Row) => r.kind === 'ref' ? lessonDisplayTitle(r.lesson) : r.lesson.title;
  const match = (r: Row) => !q || titleOf(r).toLocaleLowerCase('ru').includes(q);
  const selectedUnit = units.find(u => u.rows.some(r => r.id === selectedId))?.name;
  const isOpen = (name: string) => open[name] ?? name === (selectedUnit ?? units[0]?.name);
  const card = (r: Row) => <button key={r.id} type="button" onClick={() => r.kind === 'ref' ? onPickReference(r.lesson) : onPickMine(r.lesson)} aria-current={selectedId === r.id ? 'true' : undefined} className="ds-lesson-card">
    <span className="flex gap-1.5">{r.kind === 'ref' && <span className="shrink-0">{r.lesson.lessonNumber}.</span>}<span className="min-w-0">{titleOf(r)}</span></span>
    {isPrepared(r.id) && <span className={`ds-lesson-meta ${r.kind === 'ref' ? '' : '!pl-0'}`}>Подготовлен</span>}
  </button>;
  const visibleUnits = units.map(u => ({ ...u, rows: u.rows.filter(match) })).filter(u => !q || u.rows.length);
  const flat = (reference.length ? [] : mine).map(l => ({ kind: 'mine' as const, lesson: l, id: l.id })).filter(match);
  const nothing = q && (reference.length ? !visibleUnits.length : !flat.length);
  const dropdowns = (grades.length > 1 || subjects.length > 1) && <div className="flex gap-2">
    {grades.length > 1 && <DsDropdown className="min-w-0 flex-1" label="Класс" value={grade} options={grades.map(g => ({ value: g, label: classLabel(g) }))} onChange={onGrade} />}
    {subjects.length > 1 && <DsDropdown className="min-w-0 flex-1" label="Предмет" value={subject} options={subjects.map(s => ({ value: s, label: s }))} onChange={onSubject} />}
  </div>;
  return <aside className="ds-sidebar" aria-label="Мои уроки">
    <div className="flex items-center justify-between gap-3">
      <h2 className="ds-h4">Мои уроки</h2>
      <button type="button" className="ds-simple-brand" onClick={onCreate}><Plus size={20} aria-hidden />Создать</button>
    </div>
    {reference.length > 0 && <label className="ds-search"><Search size={20} aria-hidden className="shrink-0 text-ds-default" /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Поиск по теме урока" aria-label="Поиск урока" />{query && <button type="button" aria-label="Очистить поиск" onClick={() => setQuery('')} className="shrink-0 text-ds-tertiary"><X size={20} aria-hidden /></button>}</label>}
    {dropdowns}
    {nothing ? <div className="ds-empty"><p className="ds-h3">Ничего не найдено</p><p className="text-base leading-6">Попробуйте другой запрос</p></div>
      : <div className="-mx-2 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-2">
        {reference.length ? visibleUnits.map(u => {
          const expanded = q ? true : isOpen(u.name);
          return <div key={u.name} className="flex flex-col gap-1">
            <button type="button" className="ds-theme-title" aria-expanded={expanded} onClick={() => setOpen(o => ({ ...o, [u.name]: !expanded }))}>
              <span className="min-w-0 flex-1 text-left">{u.name} ({u.hours} {hoursWord(u.hours)})</span>{expanded ? <ChevronUp size={20} aria-hidden /> : <ChevronDown size={20} aria-hidden />}
            </button>
            {expanded && <div className="flex flex-col gap-1 pl-2">{u.rows.map(card)}</div>}
          </div>;
        }) : flat.map(card)}
      </div>}
  </aside>;
}
