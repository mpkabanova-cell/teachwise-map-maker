import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Plus, Search } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { getLessons, lessonDisplayTitle, subjects, grades, type Lesson } from '@/lib/lesson-data';

type Props = {
  subject: string; grade: string; available: boolean;
  onSubject: (v: string) => void; onGrade: (v: string) => void;
  selected: number | undefined; prepared: Set<number>; currentUnit: string | undefined;
  onPick: (lesson: Lesson) => void; onCreate: () => void;
};

/** «Lessons Wrapper / 2 subject» из макета: предмет, класс, поиск и темы со списками уроков. */
export function LessonSidebar({ subject, grade, available, onSubject, onGrade, selected, prepared, currentUnit, onPick, onCreate }: Props) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const units = useMemo(() => {
    const map = new Map<string, Lesson[]>();
    for (const l of getLessons(subject, grade)) { const list = map.get(l.unitTopic) ?? []; list.push(l); map.set(l.unitTopic, list); }
    return [...map.entries()].map(([name, list]) => ({ name, list, hours: list.reduce((s, l) => s + (l.hours || 1), 0) }));
  }, [subject, grade]);
  const q = query.trim().toLocaleLowerCase('ru');
  const selectedUnit = units.find(u => u.list.some(l => l.lessonNumber === selected))?.name;
  const isOpen = (name: string) => open[name] ?? (name === (selectedUnit ?? currentUnit ?? units[0]?.name));
  return <aside className="ds-sidebar" aria-label="Мои уроки">
    <div className="flex items-center justify-between gap-3 pb-2">
      <h2 className="ds-h4">Мои уроки</h2>
      <button type="button" className="ds-simple-brand" onClick={onCreate}><Plus size={20} aria-hidden />Создать</button>
    </div>
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)] gap-2">
      <Select value={subject} onValueChange={onSubject}><SelectTrigger className="ds-field" aria-label="Предмет"><SelectValue /></SelectTrigger><SelectContent className="max-h-80">{subjects.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent></Select>
      <Select value={grade} onValueChange={onGrade}><SelectTrigger className="ds-field" aria-label="Класс"><SelectValue /></SelectTrigger><SelectContent>{grades.map(g => <SelectItem key={g} value={g}>{g}</SelectItem>)}</SelectContent></Select>
    </div>
    {available ? <>
      <label className="ds-search"><Search size={20} aria-hidden className="shrink-0 text-ds-tertiary" /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Поиск по теме урока" aria-label="Поиск урока" /></label>
      <div className="-mx-2 min-h-0 flex-1 overflow-y-auto px-2">
        {units.map(u => {
          const list = q ? u.list.filter(l => `${l.lessonNumber} ${lessonDisplayTitle(l)} ${l.unitTopic}`.toLocaleLowerCase('ru').includes(q)) : u.list;
          if (q && !list.length) return null;
          const expanded = q ? true : isOpen(u.name);
          return <div key={u.name} className="flex flex-col gap-1">
            <button type="button" className="ds-theme-title" aria-expanded={expanded} onClick={() => setOpen(o => ({ ...o, [u.name]: !expanded }))}>
              <span className="min-w-0 flex-1 text-left">{u.name} ({u.hours} ч.)</span>{expanded ? <ChevronUp size={20} aria-hidden /> : <ChevronDown size={20} aria-hidden />}
            </button>
            {expanded && list.map(l => <button key={l.lessonNumber} type="button" onClick={() => onPick(l)} aria-current={selected === l.lessonNumber ? 'true' : undefined} className="ds-lesson-card">
              <span className="flex gap-1.5"><span className="shrink-0">{l.lessonNumber}.</span><span className="min-w-0">{lessonDisplayTitle(l)}</span></span>
              {prepared.has(l.lessonNumber) && <span className="ds-lesson-meta">Подготовлен</span>}
            </button>)}
          </div>;
        })}
      </div>
    </> : <p className="ds-body-s text-ds-secondary">Справочник для этого предмета и класса пока не подключён. Опишите урок справа — план составится по вашей теме.</p>}
  </aside>;
}
