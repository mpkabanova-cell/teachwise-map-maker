import { AlertCircle, ChevronDown, ChevronUp, Download, Copy, GripVertical, MoreVertical, Plus, Send, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Editable } from '@/components/rich-editor';
import { RichView, plainText } from '@/components/ds-controls';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { totalMinutes, type EditorPlan, type EditorStage } from '@/lib/plan-model';

type Update = (fn: (p: EditorPlan) => EditorPlan) => void;
const SOON = 'Скоро';

/** «Chose Materials Block»: creation services are not connected yet, so every action is inactive. */
export function MaterialsBlock({ plan }: { plan: EditorPlan | undefined }) {
  const titles = plan?.materials.map(m => m.title) ?? ['Презентация', 'Рабочий лист', 'Домашние задания', 'Классная работа', 'Мотивирующее задание'];
  const configurable = new Set(['Презентация', 'Рабочий лист', 'Мотивирующее задание']);
  return <section aria-label="Материалы к уроку" className="pt-6">
    <div className="mb-4 flex items-center justify-between gap-3">
      <h2 className="ds-h4">Материалы к уроку</h2>
      <button type="button" disabled title={SOON} className="ds-simple-brand"><Plus size={20} aria-hidden />Загрузить своё</button>
    </div>
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {titles.map(t => <div key={t} className="ds-material-card">
        <h3 className="text-base font-medium leading-6">{t}</h3>
        <div className="mt-6 flex items-center gap-2">
          <button type="button" disabled title={SOON} className="ds-btn ds-btn-sm ds-btn-secondary !opacity-100 text-ds-default">Создать</button>
          {configurable.has(t) && <button type="button" disabled title={SOON} className="ds-btn ds-btn-sm text-ds-secondary">Настроить</button>}
        </div>
      </div>)}
      <button type="button" disabled title={SOON} className="flex min-h-[128px] items-center justify-center gap-2 rounded-[12px] border border-dashed border-ds-border text-base text-ds-default"><Plus size={20} aria-hidden />Создать ещё</button>
    </div>
  </section>;
}

const Field = ({ edit, html, label, onChange, className = '' }: { edit: boolean; html: string; label: string; onChange: (v: string) => void; className?: string }) =>
  edit ? <Editable label={label} value={html} onChange={onChange} className={`result-rich ds-text ${className}`} /> : <RichView html={html} className={`ds-text ${className}`} />;

/** «Tasks Block / Opened»: goal (when the hero has none), tasks, planned results and key concepts. */
export function TasksBlock({ plan, withGoal, update, warning }: { plan: EditorPlan; withGoal: boolean; update?: Update | undefined; warning?: string | undefined }) {
  const [open, setOpen] = useState(true);
  const edit = Boolean(update);
  const set = (fn: (p: EditorPlan) => EditorPlan) => update?.(fn);
  const title = withGoal ? 'Цель, задачи, результаты и основные понятия' : 'Задачи, результаты и основные понятия';
  return <section className="ds-block" aria-label={title}>
    <div className="ds-block-head">
      <h2 className="ds-h3 flex min-w-0 flex-1 items-center gap-2">{title}{warning && <TooltipProvider delayDuration={0}><Tooltip><TooltipTrigger asChild><span tabIndex={0} aria-label={warning} className="inline-flex text-[#f5821f]"><AlertCircle size={20} aria-hidden fill="currentColor" stroke="white" /></span></TooltipTrigger><TooltipContent>{warning}</TooltipContent></Tooltip></TooltipProvider>}</h2>
      <button type="button" className="ds-ghost" aria-expanded={open} aria-label={open ? 'Свернуть блок' : 'Развернуть блок'} onClick={() => setOpen(o => !o)}>{open ? <ChevronUp size={20} aria-hidden /> : <ChevronDown size={20} aria-hidden />}</button>
    </div>
    {open && <div className="ds-block-body">
      {withGoal && <div className="ds-section"><h3 className="ds-h4">Цель урока</h3><Field edit={edit} label="Цель урока" html={plan.header.goal} onChange={v => set(p => ({ ...p, header: { ...p.header, goal: v } }))} /></div>}
      <div className="ds-section"><h3 className="ds-h4">Задачи урока</h3><Field edit={edit} label="Задачи урока" html={plan.objectives} onChange={v => set(p => ({ ...p, objectives: v }))} /></div>
      <div className="ds-section"><h3 className="ds-h4">Планируемые результаты</h3>
        {plan.results.map(r => <div key={r.id} className="ds-group"><h4 className="ds-group-label">{r.label}</h4><Field edit={edit} label={`${r.label} результаты`} html={r.content} onChange={v => set(p => ({ ...p, results: p.results.map(x => x.id === r.id ? { ...x, content: v } : x) }))} /></div>)}
      </div>
      <div className="ds-section"><h3 className="ds-h4">Основные понятия</h3><Field edit={edit} label="Основные понятия" html={plan.concepts} onChange={v => set(p => ({ ...p, concepts: v }))} /></div>
    </div>}
  </section>;
}

/** «Lesson Plan Header»: «Ход урока» with the total minutes badge; the body is the list of «Plan step». */
export function PlanHeader({ total, over, open, onToggle, actions }: { total: number; over: boolean; open: boolean; onToggle: () => void; actions?: ReactNode }) {
  return <div className="ds-plan-header">
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-4">
      <h2 className="ds-h4 whitespace-nowrap">Ход урока</h2>
      <span className={`ds-badge ${over ? 'ds-badge-danger' : ''}`}>{total} минут</span>
      {actions}
    </div>
    <button type="button" className="ds-ghost" aria-expanded={open} aria-label={open ? 'Свернуть ход урока' : 'Развернуть ход урока'} onClick={onToggle}>{open ? <ChevronUp size={20} aria-hidden /> : <ChevronDown size={20} aria-hidden />}</button>
  </div>;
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
    if (!edit && !plainText(html)) return null;
    return <div key={field} className="ds-group"><h4 className="ds-group-label">{name}</h4>{edit ? <Editable label={`${['Действия учеников этапа', 'Результат этапа', 'Материалы этапа'][k]} ${i + 1}`} value={html} placeholder="Заполните поле" onChange={v => setStage(s.id, { [field]: v })} className="result-rich ds-text" /> : <RichView html={html} className="ds-text" />}</div>;
  });
  return <ol className="ds-stages" aria-label="Этапы урока">
    {plan.stages.map((s, i) => <li key={s.id} className="ds-step" data-dragging={drag === s.id ? '' : undefined} data-over={over === s.id && drag !== s.id ? '' : undefined}
      onDragOver={edit ? e => { e.preventDefault(); setOver(s.id); } : undefined} onDragLeave={edit ? () => setOver(o => o === s.id ? undefined : o) : undefined}
      onDrop={edit ? e => { e.preventDefault(); if (drag) move(drag, s.id); setDrag(undefined); setOver(undefined); } : undefined}>
      <div className="ds-step-time">{edit
        ? <label className="inline-flex items-baseline gap-1"><input inputMode="numeric" value={String(s.minutes)} style={{ width: `${Math.max(1, String(s.minutes).length)}ch` }} aria-label={`Длительность этапа ${i + 1}, минут`} onChange={e => setStage(s.id, { minutes: clampMinutes(e.target.value) })} />мин</label>
        : <>{s.minutes} мин</>}</div>
      <div className="ds-step-content">
        <div className="flex flex-col gap-2">
          <div className="ds-step-title flex pr-10"><span className="mr-1 shrink-0">Этап {i + 1}.</span>{edit ? <Editable as="h3" label={`Название этапа ${i + 1}`} singleLine value={s.title} onChange={v => setStage(s.id, { title: v })} className="min-w-0 flex-1" /> : <h3 className="min-w-0 flex-1">{s.title}</h3>}</div>
          {(edit || plainText(s.goal)) && <div className="ds-step-goal"><span>Цель этапа: </span>{edit ? <Editable as="span" label={`Цель этапа ${i + 1}`} placeholder="Укажите цель этапа" value={s.goal} onChange={v => setStage(s.id, { goal: v })} className="result-rich rich-inline" /> : <RichView html={s.goal} className="rich-inline inline" />}</div>}
        </div>
        {edit ? <Editable label={`Сценарий этапа ${i + 1}`} value={s.scenario} onChange={v => setStage(s.id, { scenario: v })} className="result-rich ds-text" /> : <RichView html={s.scenario} className="ds-text" />}
        {extra(s, i)}
        {i === plan.stages.length - 1 && plainText(plan.homework) && <div id="block-homework" className="ds-group"><h4 className="ds-group-label">{plan.labels.homework}</h4>{edit ? <Editable label="Домашнее задание" value={plan.homework} onChange={v => update?.(p => ({ ...p, homework: v }))} className="result-rich ds-text" /> : <RichView html={plan.homework} className="ds-text" />}</div>}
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
    <DropdownMenuTrigger asChild disabled={disabled}><button type="button" className="ds-icon-btn" aria-label="Действия с уроком"><MoreVertical size={20} aria-hidden className={trigger === 'horizontal' ? 'rotate-90' : ''} /></button></DropdownMenuTrigger>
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
