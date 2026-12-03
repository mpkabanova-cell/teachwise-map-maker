import { ArrowLeft, ArrowUp, ChevronDown, CornerDownRight, LoaderCircle, RefreshCw, Sparkles, Undo2, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { DsDropdown } from '@/components/ds-controls';
import { ContentBlock, LessonMenu, MaterialsBlock, PlanHeader, StagesList, TasksBlock, type DownloadKind } from '@/components/lesson-blocks';
import { Editable } from '@/components/rich-editor';
import { LESSON_DURATIONS } from '@/lib/lesson-plan';
import { LESSON_TYPE_OPTIONS, lessonTypeKey, lessonTypeLabel } from '@/lib/lesson-types';
import { className } from '@/lib/my-lessons';
import { totalMinutes, type EditorPlan } from '@/lib/plan-model';

type Update = (fn: (p: EditorPlan) => EditorPlan) => void;
const SUGGESTIONS = ['Предложить вариант без устройств', 'Добавить задание повышенной сложности', 'Адаптировать под уровень класса', 'Добавить групповую работу'];

/** Fullscreen lesson editing («Редактирование урока»): inline restricted WYSIWYG, stage minutes, order and deletion; the AI assistant is not connected yet. */
export function PlanEditor({ plan, update, onRegenerate, regenerating, canUndoRegenerate, onUndoRegenerate, onBack, onDownload, onDelete, onAdapt, adapting = false, free = false }: {
  plan: EditorPlan; update: Update; onRegenerate: () => void; regenerating: boolean; canUndoRegenerate: boolean; onUndoRegenerate: () => void;
  onBack?: () => void; onDownload?: (k: DownloadKind) => void; onDelete?: () => void; onAdapt?: () => void; adapting?: boolean; free?: boolean;
}) {
  const originalType = useRef(plan.header.lessonType);
  const [dismissed, setDismissed] = useState(false);
  const [aiOpen, setAiOpen] = useState(true);
  const total = totalMinutes(plan);
  const duration = plan.header.durationMinutes;
  const typeChanged = plan.header.lessonType !== originalType.current;
  const setType = (label: string) => { setDismissed(false); update(p => ({ ...p, header: { ...p.header, lessonType: lessonTypeKey(label) ?? label } })); };
  const textTrigger = (open: boolean, text: string) => <><span>{text}</span><ChevronDown size={20} aria-hidden className={open ? 'rotate-180' : ''} /></>;
  return <div className="ds-edit">
    <div className="ds-edit-top">
      <button type="button" className="ds-icon-btn" aria-label="Назад к уроку" onClick={onBack}><ArrowLeft size={20} aria-hidden /></button>
      <div className="ml-auto flex items-center gap-2">
        {onDownload && onDelete && <LessonMenu trigger="horizontal" canCard={Boolean(plan.source)} onDownload={onDownload} onDelete={onDelete} />}
        <button type="button" disabled title="Скоро" className="ds-btn ds-btn-sm ds-btn-white disabled:!opacity-100 disabled:text-ds-tertiary">Загрузить запись урока</button>
        <button type="button" disabled title="Скоро" className="ds-btn ds-btn-sm ds-btn-brand">Провести урок</button>
      </div>
    </div>
    <div className="ds-edit-body" data-ai={aiOpen ? 'open' : 'closed'}>
      <div className="ds-edit-card">
        <div className="plan-editor mx-auto flex max-w-[960px] flex-col gap-2">
          <header className="flex flex-col items-center gap-2 text-center">
            <Editable as="h1" label="Тема урока" singleLine value={plan.header.title} onChange={v => update(p => ({ ...p, header: { ...p.header, title: v } }))} className="ds-h2 max-w-[960px]" />
            <div className="ds-body-s flex flex-wrap items-center justify-center gap-x-2">
              {!free && <><span className="text-ds-link">{plan.header.subject} {className(plan.header.grade)}</span><span aria-hidden>•</span></>}
              <DsDropdown label="Тип урока" value={lessonTypeLabel(plan.header.lessonType)} options={LESSON_TYPE_OPTIONS.map(o => ({ value: o.label, label: o.label }))} onChange={setType} trigger={textTrigger} />
              <span aria-hidden>•</span>
              <DsDropdown label="Длительность урока" value={String(duration)} options={LESSON_DURATIONS.map(d => ({ value: String(d), label: `${d} минут` }))} onChange={v => update(p => ({ ...p, header: { ...p.header, durationMinutes: Number(v) } }))} trigger={textTrigger} />
            </div>
            {!free && <div className="mt-4 max-w-[800px] text-base leading-6"><span>Цель урока — </span><Editable as="span" label="Цель урока" value={plan.header.goal} onChange={v => update(p => ({ ...p, header: { ...p.header, goal: v } }))} className="result-rich rich-inline" /></div>}
          </header>
          <MaterialsBlock plan={plan} />
          {typeChanged && !dismissed && <div className="ds-banner mt-4" role="status">
            <span className="min-w-0 flex-1">Вы изменили тип урока, необходимо адаптировать весь контент под новый урок</span>
            <button type="button" className="ds-btn ds-btn-sm ds-btn-white" disabled={adapting || !onAdapt} onClick={onAdapt}>{adapting && <LoaderCircle size={16} aria-hidden className="animate-spin" />}Адаптировать</button>
            <button type="button" className="ds-ghost text-white" aria-label="Закрыть уведомление" onClick={() => setDismissed(true)}><X size={20} aria-hidden /></button>
          </div>}
          <div className={typeChanged && !dismissed ? '' : 'mt-2'}><TasksBlock plan={plan} withGoal={free} update={update} warning={typeChanged ? 'Не соответствует типу урока' : undefined} /></div>
          <div id="block-stages"><PlanHeader total={total} over={total > duration} open onToggle={() => {}} actions={<div className="ml-auto flex gap-2">
            {canUndoRegenerate && <button type="button" className="ds-simple-brand-s" onClick={onUndoRegenerate}><Undo2 size={20} aria-hidden />Отменить замену</button>}
            <button type="button" className="ds-simple-brand-s" disabled={regenerating} onClick={onRegenerate}>{regenerating ? <LoaderCircle size={20} aria-hidden className="animate-spin" /> : <RefreshCw size={20} aria-hidden />}{regenerating ? 'Перегенерируем…' : 'Перегенерировать'}</button>
          </div>} /></div>
          {total > duration && <div className="ds-banner" role="alert">Общее время этапов — {total} мин, это больше длительности урока ({duration} мин). Сократите время этапов или перегенерируйте ход урока.</div>}
          {total < duration && <p role="alert" className="ds-body-s text-ds-secondary">Сумма этапов {total} мин, а урок длится {duration} мин. Черновик сохраняется, но для скачивания Word распределите время.</p>}
          <StagesList plan={plan} update={update} />
          <ContentBlock plan={plan} update={update} />
        </div>
      </div>
      {aiOpen && <aside className="ds-ai" aria-label="ИИ-помощник">
        <div className="flex h-[72px] items-center gap-2 px-6"><Sparkles size={20} aria-hidden className="text-ds-brand" /><h2 className="flex-1 text-base font-medium leading-6">ИИ-помощник</h2><button type="button" className="ds-ghost" aria-label="Закрыть ИИ-помощника" onClick={() => setAiOpen(false)}><X size={20} aria-hidden /></button></div>
        <div className="flex flex-1 flex-col justify-end gap-4 px-6 pb-4">
          <p className="ds-h5">Вы можете изменить урок вручную или с помощью ИИ</p>
          <ul className="flex flex-col gap-4">{SUGGESTIONS.map(s => <li key={s}><button type="button" disabled title="Скоро" className="flex items-center gap-2 ds-body-s text-ds-default disabled:cursor-not-allowed"><CornerDownRight size={20} aria-hidden className="text-ds-brand" />{s}</button></li>)}</ul>
        </div>
        <div className="px-4 pb-4">
          <div className="flex h-[112px] flex-col rounded-[16px] bg-ds-bg-secondary p-4"><textarea disabled title="Скоро" aria-label="Сообщение ИИ-помощнику" placeholder="Напишите, с чем вам помочь" className="flex-1 resize-none bg-transparent text-base leading-6 outline-hidden placeholder:text-ds-tertiary disabled:cursor-not-allowed" /><button type="button" disabled title="Скоро" aria-label="Отправить" className="self-end text-ds-tertiary"><ArrowUp size={20} aria-hidden /></button></div>
          <p className="ds-body-s mt-2 text-center text-ds-tertiary">ИИ-помощник может допускать ошибки</p>
        </div>
      </aside>}
    </div>
    {!aiOpen && <button type="button" className="ds-ai-orb" aria-label="Открыть ИИ-помощника" onClick={() => setAiOpen(true)}><Sparkles size={24} aria-hidden /></button>}
  </div>;
}
