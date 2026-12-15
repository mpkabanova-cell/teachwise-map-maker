import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { DsDropdown, useDismiss } from '@/components/ds-controls';
import { getLessons, grades, lessonDisplayTitle, subjects, type Lesson } from '@/lib/lesson-data';
import { DEFAULT_DURATION, LESSON_DURATIONS } from '@/lib/lesson-plan';
import { PROMPT_VERSIONS, type PromptVersion } from '@/lib/prompt-versions';
import { LESSON_TYPE_OPTIONS, lessonTypeKey, lessonTypeLabel } from '@/lib/lesson-types';

export type CreateLessonRequest = { subject: string; grade: string; topic: string; lesson?: Lesson | undefined; lessonType?: string | undefined; durationMinutes: number; notes?: string | undefined; promptVersion: PromptVersion; afterLessonNumber?: number | undefined };
export type CreateLessonInitial = { subject?: string | undefined; grade?: string | undefined; lesson?: Lesson | undefined };

const gradeOptions = grades.map(g => ({ value: g, label: String(Number.parseInt(g, 10)) }));
const subjectOptions = subjects.map(s => ({ value: s, label: s }));
const typeOptions = LESSON_TYPE_OPTIONS.map(o => ({ value: o.label, label: o.label }));
/** A teacher's own topic is «Изучение нового» until another type is chosen. */
const FREE_DEFAULT_TYPE = 'Изучение нового';
const durationOptions = LESSON_DURATIONS.map(d => ({ value: String(d), label: `${d} минут` }));

/** «Создание урока»: subject, parallel and topic are required; type, duration, wishes and materials are optional. */
export function CreateLessonDialog({ initial, onCancel, onCreate }: { initial: CreateLessonInitial; onCancel: () => void; onCreate: (r: CreateLessonRequest) => void }) {
  const [subject, setSubject] = useState(initial.subject);
  const [grade, setGrade] = useState(initial.grade);
  const [topic, setTopic] = useState(initial.lesson ? lessonDisplayTitle(initial.lesson) : '');
  const [lesson, setLesson] = useState<Lesson | undefined>(initial.lesson);
  const [after, setAfter] = useState<string>();
  const [more, setMore] = useState(false);
  const [type, setType] = useState<string>();
  const [duration, setDuration] = useState(String(DEFAULT_DURATION));
  const [prompt, setPrompt] = useState<PromptVersion>('v0712');
  const [wishes, setWishes] = useState('');
  const [suggest, setSuggest] = useState(false);
  const suggestRef = useDismiss(suggest, () => setSuggest(false));
  const reference = useMemo(() => subject && grade ? getLessons(subject, grade) : [], [subject, grade]);
  const q = topic.trim().toLocaleLowerCase('ru');
  const matches = useMemo(() => (q ? reference.filter(l => lessonDisplayTitle(l).toLocaleLowerCase('ru').includes(q)) : reference).slice(0, 60), [reference, q]);
  const custom = !lesson && topic.trim().length > 0;
  const needsAfter = custom && reference.length > 0;
  const valid = Boolean(subject && grade && topic.trim().length >= 3 && (!needsAfter || after));
  useEffect(() => { const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !suggest) onCancel(); }; document.addEventListener('keydown', onKey); return () => document.removeEventListener('keydown', onKey); }, [onCancel, suggest]);
  const resetTopic = () => { setLesson(undefined); setAfter(undefined); };
  const pick = (l: Lesson) => { setLesson(l); setType(undefined); setTopic(lessonDisplayTitle(l)); setAfter(undefined); setSuggest(false); };
  // The old prompt keeps its own rules: the reference type is fixed and a free topic has no default type.
  const current = prompt !== 'old';
  const referenceType = lesson && lessonTypeLabel(lesson.lessonType);
  const shownType = lesson ? (current && type) || referenceType : type ?? (current ? FREE_DEFAULT_TYPE : undefined);
  const submit = () => {
    if (!valid || !subject || !grade) return;
    onCreate({ subject, grade, topic: topic.trim(), lesson, lessonType: lesson ? (shownType && shownType !== referenceType ? lessonTypeKey(shownType) ?? lesson.lessonType : lesson.lessonType) : shownType, durationMinutes: Number(duration), notes: wishes.trim() || undefined, promptVersion: prompt, afterLessonNumber: needsAfter ? Number(after) : undefined });
  };
  return <div className="ds-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onCancel(); }}>
    <div role="dialog" aria-modal="true" aria-labelledby="create-lesson-title" className="ds-modal">
      <div className="flex items-start gap-4">
        <h2 id="create-lesson-title" className="ds-h3 min-w-0 flex-1">Создание урока</h2>
        <button type="button" className="ds-ghost" aria-label="Закрыть" onClick={onCancel}><X size={20} aria-hidden /></button>
      </div>
      <div className="flex flex-col gap-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <div><span className="ds-label">Предмет<span className="ds-required">*</span></span>
            <DsDropdown label="Предмет" placeholder="Выберите предмет" value={subject} options={subjectOptions} onChange={v => { setSubject(v); resetTopic(); setTopic(''); }} /></div>
          <div><span className="ds-label">Параллель<span className="ds-required">*</span></span>
            <DsDropdown label="Параллель" placeholder="Выберите параллель" value={grade} options={gradeOptions} onChange={v => { setGrade(v); resetTopic(); setTopic(''); }} /></div>
        </div>
        <div ref={suggestRef} className="relative">
          <label htmlFor="lesson-topic" className="ds-label !pb-0">Тема урока<span className="ds-required">*</span></label>
          <p id="lesson-topic-hint" className="ds-body-s mb-2 text-ds-secondary">Тематический план будет сохранён в «Тематические планы»</p>
          <div className="ds-input">
            <input id="lesson-topic" role="combobox" aria-expanded={suggest && matches.length > 0} aria-autocomplete="list" aria-describedby="lesson-topic-hint" autoComplete="off" value={topic} maxLength={300} placeholder="Введите или выберите тему урока"
              onFocus={() => setSuggest(true)} onChange={e => { setTopic(e.target.value); setSuggest(true); const exact = reference.find(l => lessonDisplayTitle(l) === e.target.value.trim()); if (exact) setLesson(exact); else resetTopic(); }} />
            <button type="button" tabIndex={-1} aria-label="Показать темы" onClick={() => setSuggest(s => !s)} className="shrink-0">{suggest ? <ChevronUp size={20} aria-hidden /> : <ChevronDown size={20} aria-hidden />}</button>
          </div>
          {suggest && matches.length > 0 && <div role="listbox" aria-label="Темы из тематического плана" className="ds-options">
            {matches.map(l => <button key={l.lessonNumber} type="button" role="option" aria-selected={lesson?.lessonNumber === l.lessonNumber} onClick={() => pick(l)} className="ds-option">
              <span className="min-w-0">{lessonDisplayTitle(l)}<span className="ds-option-meta block">{l.lessonNumber}. {l.unitTopic}</span></span>
            </button>)}
          </div>}
        </div>
        {needsAfter && <div className="ds-inset-box">
          <p className="ds-body-s">В классе уже есть уроки. Укажите, после какого урока из плана поставить новый</p>
          <DsDropdown label="После какого урока" placeholder="Выберите тему урока" value={after} options={reference.map(l => ({ value: String(l.lessonNumber), label: `${l.lessonNumber}. ${lessonDisplayTitle(l)}` }))} onChange={setAfter} />
        </div>}
        <div className="grid gap-4 sm:grid-cols-2 sm:gap-6">
          <div><span className="ds-label">Тип урока</span><DsDropdown label="Тип урока" placeholder="Выберите тип урока" value={shownType} options={typeOptions} disabled={Boolean(lesson) && !current} onChange={setType} /></div>
          <div><span className="ds-label">Длительность</span><DsDropdown label="Длительность" value={duration} options={durationOptions} onChange={setDuration} /></div>
        </div>
      </div>
      <div className="flex flex-col gap-6">
        <div className="flex justify-center py-1"><button type="button" className="ds-simple-brand-s" aria-expanded={more} onClick={() => setMore(m => !m)}>{more ? <ChevronUp size={20} aria-hidden /> : <ChevronDown size={20} aria-hidden />}{more ? 'Скрыть дополнительные настройки' : 'Показать дополнительные настройки'}</button></div>
        {more && <>
          <div><span className="ds-label">Версия промпта</span><DsDropdown label="Версия промпта" value={prompt} options={PROMPT_VERSIONS.map(o => ({ value: o.value, label: o.label }))} onChange={v => setPrompt(v as PromptVersion)} /></div>
          <div>
            <label htmlFor="lesson-wishes" className="ds-label">Пожелания</label>
            <div className="relative">
              <textarea id="lesson-wishes" className="ds-textarea" value={wishes} maxLength={2000} onChange={e => setWishes(e.target.value)} placeholder="Например, добавить 3 задания для самостоятельной работы" />
              <span className="ds-textarea-counter">{wishes.length}/2 000</span>
            </div>
          </div>
          <div className="ds-dropzone">
            <div className="flex max-w-[480px] flex-col gap-1"><p className="text-base font-medium leading-6">Добавьте свои материалы. ИИ учтёт их при подготовке плана урока</p><p className="ds-body-s text-ds-secondary">Файл не должен весить больше 10 Мб.<br />Формат — docx, pdf, jpg, png</p></div>
            <button type="button" disabled title="Скоро" className="ds-btn ds-btn-sm ds-btn-secondary ds-soon-ctl">Выбрать файл</button>
          </div>
        </>}
      </div>
      <div className="flex justify-end gap-4 pt-2">
        <button type="button" className="ds-btn ds-btn-secondary w-[160px]" onClick={onCancel}>Отменить</button>
        <button type="button" className="ds-btn ds-btn-brand w-[160px] disabled:!bg-ds-bg-secondary disabled:!text-ds-tertiary disabled:!opacity-100" disabled={!valid} onClick={submit}>Создать урок</button>
      </div>
    </div>
  </div>;
}
