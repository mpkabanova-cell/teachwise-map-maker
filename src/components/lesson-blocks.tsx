import { AlertCircle, Check, ChevronDown, ChevronUp, Download, Copy, GripVertical, MoreVertical, Send, Trash2 } from 'lucide-react';
import { useState } from 'react';
import materialsBg from '@/assets/materials-bg.webp.asset.json';
import pitchdeck from '@/assets/material-pitchdeck.webp.asset.json';
import tasks from '@/assets/material-tasks.webp.asset.json';
import worksheet from '@/assets/material-worksheet.webp.asset.json';
import { Editable } from '@/components/rich-editor';
import { RichView, plainText } from '@/components/ds-controls';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { stageField } from '@/lib/assistant-plan';
import { totalMinutes, type EditorPlan, type EditorStage } from '@/lib/plan-model';

type Update = (fn: (p: EditorPlan) => EditorPlan) => void;
const SOON = 'Скоро';

const MATERIALS = [
  { title: 'Презентация', img: pitchdeck.url, style: { width: 183, right: -35, bottom: -18 }, checked: true },
  { title: 'Интерактивные задания', img: tasks.url, style: { width: 163, right: -45, bottom: -51 }, checked: true },
  { title: 'Рабочий лист', img: worksheet.url, style: { width: 175, right: -10, bottom: -2 }, checked: true },
  { title: 'Мотивирующее задание', img: pitchdeck.url, style: { width: 183, right: -35, bottom: -18 }, checked: false },
];
/** «Chose Materials Block»: material services are not connected yet, so every control is inactive. */
export function MaterialsBlock() {
  return <section aria-label="Материалы к уроку" className="ds-materials">
    <div className="ds-materials-bg" aria-hidden><img src={materialsBg.url} alt="" /><i /><i /><i /><i /></div>
    <div className="flex w-full flex-col gap-4">
      <div className="flex items-start justify-between gap-2">
        <h2 className="ds-h4">Материалы к уроку</h2>
        <button type="button" disabled title={SOON} className="ds-simple-brand">Загрузить своё</button>
      </div>
      <div className="ds-material-grid">
        {MATERIALS.map(m => <div key={m.title} className="ds-material-card" title={SOON}>
          <span className="ds-material-glow" aria-hidden />
          <img src={m.img} alt="" style={m.style} />
          <div className="flex items-start gap-2 p-4" role="checkbox" aria-checked={m.checked} aria-disabled="true" aria-label={m.title}>
            <span className="ds-check" data-checked={m.checked ? '' : undefined}>{m.checked && <Check size={16} strokeWidth={2} aria-hidden />}</span>
            <span className="text-base font-medium leading-6">{m.title}</span>
          </div>
        </div>)}
      </div>
    </div>
    <button type="button" disabled title={SOON} className="ds-btn ds-btn-brand ds-soon-ctl w-[200px]">Подготовить урок</button>
  </section>;
}

const Field = ({ edit, html, label, onChange, className = '', field }: { edit: boolean; html: string; label: string; onChange: (v: string) => void; className?: string; field: string }) =>
  edit ? <Editable label={label} field={field} value={html} onChange={onChange} className={`result-rich ds-text ${className}`} /> : <RichView html={html} className={`ds-text ${className}`} />;

/** «Tasks Block / Opened»: goal (when the hero has none), key concepts as chips, planned results and tasks. A single group of results carries no group heading. */
export function TasksBlock({ plan, withGoal, update, warning }: { plan: EditorPlan; withGoal: boolean; update?: Update | undefined; warning?: string | undefined }) {
  const [open, setOpen] = useState(true);
  const edit = Boolean(update);
  const set = (fn: (p: EditorPlan) => EditorPlan) => update?.(fn);
  const title = withGoal ? 'Цель, задачи, результаты и основные понятия' : 'Задачи, результаты и основные понятия';
  return <section className="ds-block" aria-label={title}>
    <div className="ds-block-head">
      <h2 className="ds-h4 flex min-w-0 flex-1 items-center gap-2">{title}{warning && <TooltipProvider delayDuration={0}><Tooltip><TooltipTrigger asChild><span tabIndex={0} aria-label={warning} className="inline-flex text-[#f5821f]"><AlertCircle size={20} aria-hidden fill="currentColor" stroke="white" /></span></TooltipTrigger><TooltipContent>{warning}</TooltipContent></Tooltip></TooltipProvider>}</h2>
      <button type="button" className="ds-ghost !p-0" aria-expanded={open} aria-label={open ? 'Свернуть блок' : 'Развернуть блок'} onClick={() => setOpen(o => !o)}>{open ? <ChevronUp size={20} aria-hidden /> : <ChevronDown size={20} aria-hidden />}</button>
    </div>
    {open && <div className="ds-block-body">
      {withGoal && <div className="ds-section"><h3 className="ds-h5">Цель урока</h3><Field edit={edit} field="goal" label="Цель урока" html={plan.header.goal} onChange={v => set(p => ({ ...p, header: { ...p.header, goal: v } }))} /></div>}
      <div className="ds-section"><h3 className="ds-h5">Ключевые понятия</h3><Field edit={edit} field="keyConcepts" label="Ключевые понятия" html={plan.concepts} onChange={v => set(p => ({ ...p, concepts: v }))} className="ds-chips" /></div>
      {plainText(plan.newConcepts) && <div className="ds-section"><h3 className="ds-h5">Новые понятия</h3><Field edit={edit} field="newConcepts" label="Новые понятия" html={plan.newConcepts} onChange={v => set(p => ({ ...p, newConcepts: v }))} className="ds-chips" /></div>}
      <div className="ds-section"><h3 className="ds-h5">Планируемые результаты</h3>
        {plan.results.map(r => <div key={r.id} className="ds-group">{plan.results.length > 1 && <h4 className="ds-group-label">{r.label}</h4>}<Field edit={edit} field="educationalResults" label={plan.results.length > 1 ? `${r.label} результаты` : 'Планируемые результаты'} html={r.content} onChange={v => set(p => ({ ...p, results: p.results.map(x => x.id === r.id ? { ...x, content: v } : x) }))} /></div>)}
      </div>
      <div className="ds-section"><h3 className="ds-h5">Задачи урока</h3><Field edit={edit} field="objectives" label="Задачи урока" html={plan.objectives} onChange={v => set(p => ({ ...p, objectives: v }))} /></div>
    </div>}
  </section>;
}

/** Stage minutes: digits only, at most 99; the word «мин» is not editable. */
export const clampMinutes = (raw: string) => Math.min(99, Number.parseInt(raw.replace(/\D/g, '').slice(0, 2) || '0', 10));

export function StagesList({ plan, update }: { plan: EditorPlan; update?: Update | undefined }) {
  const [drag, setDrag] = useState<string>(); const [over, setOver] = useState<string>();
  const edit = Boolean(update);
  const setStage = (id: string, patch: Partial<EditorStage>) => update?.(p => ({ ...p, stages: p.stages.map(s => s.id === id ? { ...s, ...patch } : s) }));
  const move = (from: string, to: string) => update?.(p => { const list = [...p.stages]; const i = list.findIndex(s => s.id === from); const j = list.findIndex(s => s.id === to); if (i < 0 || j < 0 || i === j) return p; const [item] = list.splice(i, 1); list.splice(j, 0, item!); return { ...p, stages: list }; });
  const extra = (s: EditorStage, i: number) => (['students', 'result', 'materials'] as const).map((field, k) => {
    const name = ['Действия учеников', 'Результат этапа', 'Материалы'][k]!;
    const html = s[field] ?? '';
    // Empty materials are not shown at all; the other fields stay editable.
    if (!plainText(html) && (!edit || field === 'materials')) return null;
    if (field === 'materials' && plainText(html) === '—') return null;
    return <div key={field} className="ds-group"><h4 className="ds-group-label">{name}</h4>{edit ? <Editable field={stageField(s.id, (['studentActivity', 'result', 'materials'] as const)[k]!)} label={`${['Действия учеников этапа', 'Результат этапа', 'Материалы этапа'][k]} ${i + 1}`} value={html} placeholder="Заполните поле" onChange={v => setStage(s.id, { [field]: v })} className="result-rich ds-text" /> : <RichView html={html} className="ds-text" />}</div>;
  });
  return <ol className="ds-stages" aria-label="Этапы урока">
    {plan.stages.map((s, i) => <li key={s.id} className="ds-step" data-dragging={drag === s.id ? '' : undefined} data-over={over === s.id && drag !== s.id ? '' : undefined}
      onDragOver={edit ? e => { e.preventDefault(); setOver(s.id); } : undefined} onDragLeave={edit ? () => setOver(o => o === s.id ? undefined : o) : undefined}
      onDrop={edit ? e => { e.preventDefault(); if (drag) move(drag, s.id); setDrag(undefined); setOver(undefined); } : undefined}>
      <div className="ds-step-time">{edit
        ? <label className="inline-flex items-baseline gap-1"><input inputMode="numeric" data-field={stageField(s.id, 'durationMinutes')} value={String(s.minutes)} style={{ width: `${Math.max(1, String(s.minutes).length)}ch` }} aria-label={`Длительность этапа ${i + 1}, минут`} onChange={e => setStage(s.id, { minutes: clampMinutes(e.target.value) })} />мин</label>
        : <>{s.minutes} мин</>}</div>
      <div className="ds-step-content">
        <div className="flex flex-col gap-2">
          <div className="ds-step-title flex pr-10"><span className="mr-1 shrink-0">Этап {i + 1}.</span>{edit ? <Editable as="h3" field={stageField(s.id, 'title')} label={`Название этапа ${i + 1}`} singleLine value={s.title} onChange={v => setStage(s.id, { title: v })} className="min-w-0 flex-1" /> : <h3 className="min-w-0 flex-1">{s.title}</h3>}</div>
          {(edit || plainText(s.goal)) && <div className="ds-step-goal"><span>Цель этапа: </span>{edit ? <Editable as="span" field={stageField(s.id, 'goal')} label={`Цель этапа ${i + 1}`} placeholder="Укажите цель этапа" value={s.goal} onChange={v => setStage(s.id, { goal: v })} className="result-rich rich-inline" /> : <RichView html={s.goal} className="rich-inline inline" />}</div>}
        </div>
        <div className="ds-group"><h4 className="ds-group-label">Действия учителя</h4>{edit ? <Editable field={stageField(s.id, 'teacherActivity')} label={`Сценарий этапа ${i + 1}`} value={s.scenario} onChange={v => setStage(s.id, { scenario: v })} className="result-rich ds-text" /> : <RichView html={s.scenario} className="ds-text" />}</div>
        {extra(s, i)}
        {i === plan.stages.length - 1 && plainText(plan.homework) && <div id="block-homework" className="ds-group"><h4 className="ds-group-label">{plan.labels.homework}</h4>{edit ? <Editable field={stageField(s.id, 'teacherActivity')} label="Домашнее задание" value={plan.homework} onChange={v => update?.(p => ({ ...p, homework: v }))} className="result-rich ds-text" /> : <RichView html={plan.homework} className="ds-text" />}</div>}
      </div>
      {edit && <>
        <span draggable role="button" tabIndex={-1} aria-label={`Перетащить этап ${i + 1}`} className="ds-step-drag" onDragStart={e => { setDrag(s.id); e.dataTransfer.effectAllowed = 'move'; const li = (e.currentTarget as HTMLElement).closest('li'); if (li) e.dataTransfer.setDragImage(li, 20, 20); }} onDragEnd={() => { setDrag(undefined); setOver(undefined); }}><GripVertical size={20} aria-hidden /></span>
        <button type="button" className="ds-step-delete" aria-label={`Удалить этап ${i + 1}`} onClick={() => update?.(p => ({ ...p, stages: p.stages.filter(x => x.id !== s.id) }))}><Trash2 size={20} aria-hidden /></button>
      </>}
    </li>)}
  </ol>;
}

export function ContentBlock({ plan, update }: { plan: EditorPlan; update?: Update | undefined }) {
  if (!plainText(plan.content)) return null;
  return <section className="ds-block"><h2 className="ds-h4 mb-4">{plan.labels.content}</h2>{update ? <Editable label="Задания и ответы" value={plan.content} onChange={v => update(p => ({ ...p, content: v }))} className="result-rich result-content ds-text" /> : <RichView html={plan.content} className="result-content ds-text" />}</section>;
}

export type DownloadKind = 'word' | 'card' | 'markdown' | 'json';
/** «⋮» menu of a lesson: download, assign, copy, delete. */
export function LessonMenu({ disabled, onDownload, onDelete, canCard, trigger = 'vertical' }: { disabled?: boolean; onDownload: (k: DownloadKind) => void; onDelete: () => void; canCard: boolean; trigger?: 'vertical' | 'horizontal' }) {
  return <DropdownMenu modal={false}>
    <DropdownMenuTrigger asChild disabled={disabled}><button type="button" className="ds-icon-btn ds-btn-outline" aria-label="Действия с уроком"><MoreVertical size={20} aria-hidden className={trigger === 'horizontal' ? 'rotate-90' : ''} /></button></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="ds-menu border-0 p-2">
      <DropdownMenuSub>
        <DropdownMenuSubTrigger className="ds-menu-item"><Download size={20} aria-hidden />Скачать материалы</DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="ds-menu border-0 p-2">
          <DropdownMenuItem className="ds-menu-item" onSelect={() => onDownload('word')}>План урока (Word)</DropdownMenuItem>
          <DropdownMenuItem className="ds-menu-item" disabled={!canCard} onSelect={() => onDownload('card')}>Технологическая карта (Word)</DropdownMenuItem>
          <DropdownMenuItem className="ds-menu-item" onSelect={() => onDownload('markdown')}>План урока (Markdown)</DropdownMenuItem>
          <DropdownMenuItem className="ds-menu-item" onSelect={() => onDownload('json')}>План урока (JSON)</DropdownMenuItem>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuItem className="ds-menu-item" disabled title={SOON}><Send size={20} aria-hidden />Выдать задания</DropdownMenuItem>
      <DropdownMenuItem className="ds-menu-item" disabled title={SOON}><Copy size={20} aria-hidden />Копировать урок</DropdownMenuItem>
      <DropdownMenuItem className="ds-menu-item ds-menu-danger" onSelect={onDelete}><Trash2 size={20} aria-hidden />Удалить урок</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>;
}

export const planOverTime = (p: EditorPlan) => totalMinutes(p) > p.header.durationMinutes;
