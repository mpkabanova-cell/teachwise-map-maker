import { ChevronDown, ChevronUp, LoaderCircle, Sparkle, Target, Undo2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { paintChanges } from '@/components/change-highlights';
import type { PlanChanges } from '@/lib/assistant-plan';
import { DsDropdown, RichView, plainText } from '@/components/ds-controls';
import { ContentBlock, LessonMenu, MaterialsBlock, StagesList, TasksBlock, planOverTime, type DownloadKind } from '@/components/lesson-blocks';
import { Editable } from '@/components/rich-editor';
import { LESSON_DURATIONS } from '@/lib/lesson-plan';
import { className } from '@/lib/my-lessons';
import { LESSON_TYPE_OPTIONS, lessonTypeKey, lessonTypeLabel } from '@/lib/lesson-types';
import { totalMinutes, type EditorPlan } from '@/lib/plan-model';

export type LessonInfo = { title: string; subject: string; grade: string; lessonType: string | undefined; durationMinutes: number; goal?: string | undefined };
type Update = (fn: (p: EditorPlan) => EditorPlan) => void;
type Props = {
  info: LessonInfo; plan: EditorPlan | undefined; status: 'loading' | 'error' | 'ready'; free: boolean;
  /** Present when the plan is ready: every text of the page is edited in place. */
  update?: Update | undefined;
  onRetry?: () => void; onDownload: (k: DownloadKind) => void; onDelete: () => void;
  onRegenerate: (request?: string) => void | Promise<boolean | void>; regenerating: boolean; canUndoRegenerate: boolean; onUndoRegenerate: () => void;
  onAdapt?: () => void; adapting?: boolean;
  /** Fields the assistant has just changed: highlighted against the previous version. */
  changes?: PlanChanges | undefined;
};
const plainTrigger = (_open: boolean, text: string) => <span>{text}</span>;

/** «2.0.0 Lesson»: lesson header, goal, materials, tasks block and the lesson flow, edited in place; while generating, a loader replaces the plan. */
export function LessonView({ info, plan, status, free, update, onRetry, onDownload, onDelete, onRegenerate, regenerating, canUndoRegenerate, onUndoRegenerate, onAdapt, adapting = false, changes }: Props) {
  const [flowOpen, setFlowOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);
  const [regenerationRequest, setRegenerationRequest] = useState('');
  const originalType = useRef<{ value: string | undefined } | undefined>(undefined);
  const shown = useRef<PlanChanges | undefined>(undefined);
  const stagesChanged = Boolean(changes && Object.keys(changes).some(key => key.startsWith('stages.')));
  // Changed stages must be visible, so the lesson flow opens for them.
  useEffect(() => { if (stagesChanged) setFlowOpen(true); }, [changes, stagesChanged]);
  useEffect(() => {
    const first = paintChanges(document, changes);
    if (changes && first && shown.current !== changes) { shown.current = changes; first.scrollIntoView?.({ block: 'center', behavior: 'smooth' }); }
  }, [changes, flowOpen, plan]);
  useEffect(() => () => { paintChanges(document, undefined); }, []);
  const ready = status === 'ready' && plan;
  if (plan && !originalType.current) originalType.current = { value: plan.header.lessonType };
  const edit = ready ? update : undefined;
  const goal = plan ? plan.header.goal : info.goal ?? '';
  const type = lessonTypeLabel(plan?.header.lessonType ?? info.lessonType);
  const minutes = plan?.header.durationMinutes ?? info.durationMinutes;
  const total = plan ? totalMinutes(plan) : 0;
  const typeChanged = Boolean(ready && originalType.current && plan.header.lessonType !== originalType.current.value);
  const setType = (label: string) => { setDismissed(false); edit?.(p => ({ ...p, header: { ...p.header, lessonType: lessonTypeKey(label) ?? label } })); };
  return <main className="plan-editor">
    <div className="ds-lesson-actions">
      <button type="button" disabled title="Скоро" className="ds-btn ds-btn-sm ds-btn-outline ds-soon-ctl">Загрузить урок</button>
      <LessonMenu disabled={!ready} canCard={Boolean(plan?.source)} onDownload={onDownload} onDelete={onDelete} />
    </div>
    <div className="ds-lesson-col">
      <header className="flex flex-col gap-2">
        {!free && <p className="text-base leading-6 text-ds-link">{info.subject} {className(info.grade)}</p>}
        {edit && plan
          ? <Editable as="h1" field="title" label="Тема урока" singleLine value={plan.header.title} onChange={v => edit(p => ({ ...p, header: { ...p.header, title: v } }))} className="ds-h3" />
          : <h1 className="ds-h3">{plan?.header.title ?? info.title}</h1>}
        <div className="flex flex-wrap items-center gap-x-[10px] text-base leading-6">
          {edit
            ? <DsDropdown label="Тип урока" value={type} options={LESSON_TYPE_OPTIONS.map(o => ({ value: o.label, label: o.label }))} onChange={setType} trigger={plainTrigger} />
            : type && <span>{type}</span>}
          {(edit || type) && <span aria-hidden>•</span>}
          {edit
            ? <DsDropdown label="Длительность урока" value={String(minutes)} options={LESSON_DURATIONS.map(d => ({ value: String(d), label: `${d} минут` }))} onChange={v => edit(p => ({ ...p, header: { ...p.header, durationMinutes: Number(v) } }))} trigger={plainTrigger} />
            : <span>{minutes} минут</span>}
        </div>
      </header>
      <div className="flex flex-col gap-2">
        {!free && (edit || plainText(goal)) && <div className="ds-goal">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center text-ds-tertiary"><Target size={20} aria-hidden /></span>
          <div><span>Цель урока — </span>{edit
            ? <Editable as="span" field="goal" label="Цель урока" value={goal} onChange={v => edit(p => ({ ...p, header: { ...p.header, goal: v } }))} className="result-rich rich-inline" />
            : <RichView html={goal} className="rich-inline inline" />}</div>
        </div>}
        <MaterialsBlock />
        {status === 'loading' && <div className="ds-loader mt-16" role="status" aria-live="polite"><LoaderCircle size={24} aria-hidden className="text-ds-brand motion-safe:animate-spin" />Генерируем цели, задачи и план урока</div>}
        {status === 'error' && <div role="alert" className="mt-12 flex flex-col items-center gap-4 text-center"><p className="text-base leading-6">Не удалось сгенерировать цели, задачи и план урока</p><button type="button" className="ds-btn ds-btn-outline" onClick={onRetry}>Попробовать ещё раз</button></div>}
        {ready && <>
          {typeChanged && !dismissed && <div className="ds-banner" role="status">
            <span className="min-w-0 flex-1">Вы изменили тип урока, необходимо адаптировать весь контент под новый урок</span>
            <button type="button" className="ds-btn ds-btn-sm ds-btn-white" disabled={adapting || !onAdapt} onClick={onAdapt}>{adapting && <LoaderCircle size={16} aria-hidden className="animate-spin" />}Адаптировать</button>
            <button type="button" className="ds-ghost text-white" aria-label="Закрыть уведомление" onClick={() => setDismissed(true)}><X size={20} aria-hidden /></button>
          </div>}
          <TasksBlock plan={plan} withGoal={free} update={edit} warning={typeChanged ? 'Не соответствует типу урока' : undefined} />
          <section id="block-stages" className="ds-block flex flex-col gap-4" aria-label="Ход урока">
            <div className="ds-block-head flex-wrap !gap-x-6 gap-y-2">
              <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <div className="flex items-center gap-2"><h2 className="ds-h4 whitespace-nowrap">Ход урока</h2><span className={`ds-badge ${planOverTime(plan) ? 'ds-badge-danger' : ''}`}>{total} минут</span></div>
                {edit && <div className="flex flex-wrap items-center gap-4">
                  {canUndoRegenerate && <button type="button" className="ds-simple-brand-s" onClick={onUndoRegenerate}><Undo2 size={20} aria-hidden />Отменить замену</button>}
                  <button type="button" className="ds-btn-regen" disabled={regenerating} aria-expanded={requestOpen} aria-controls="regeneration-form" onClick={() => setRequestOpen(o => !o)}>{regenerating ? <LoaderCircle size={16} aria-hidden className="animate-spin" /> : <Sparkle size={16} aria-hidden />}{regenerating ? 'Перегенерируем…' : 'Перегенерировать'}</button>
                </div>}
              </div>
              <button type="button" className="ds-ghost !p-0" aria-expanded={flowOpen} aria-label={flowOpen ? 'Свернуть ход урока' : 'Развернуть ход урока'} onClick={() => setFlowOpen(o => !o)}>{flowOpen ? <ChevronUp size={20} aria-hidden /> : <ChevronDown size={20} aria-hidden />}</button>
            </div>
            {edit && requestOpen && <form id="regeneration-form" className="flex flex-col gap-4" onSubmit={async e => {
              e.preventDefault();
              if (regenerating) return;
              const result = await onRegenerate(regenerationRequest.trim() || undefined);
              if (result !== false) { setRequestOpen(false); setRegenerationRequest(''); }
            }}>
              <div>
                <label htmlFor="regeneration-request" className="ds-label">Что изменить в ходе урока?</label>
                <div className="relative">
                  <textarea id="regeneration-request" className="ds-textarea" autoFocus maxLength={2000} value={regenerationRequest} disabled={regenerating} onChange={e => setRegenerationRequest(e.target.value)} aria-describedby="regeneration-hint" placeholder="Например, добавить работу в парах и заменить задания на более сложные" />
                  <span className="ds-textarea-counter">{regenerationRequest.length}/2 000</span>
                </div>
                <p id="regeneration-hint" className="ds-body-s mt-2 text-ds-secondary">Можно оставить поле пустым для нового варианта. Изменится только ход урока — остальные блоки сохранятся.</p>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" className="ds-btn ds-btn-outline" disabled={regenerating} onClick={() => setRequestOpen(false)}>Отмена</button>
                <button type="submit" className="ds-btn ds-btn-brand" disabled={regenerating}>{regenerating && <LoaderCircle size={16} aria-hidden className="animate-spin" />}{regenerating ? 'Перегенерируем…' : 'Обновить ход урока'}</button>
              </div>
            </form>}
            {total > minutes && <div className="ds-banner" role="alert">Общее время этапов — {total} мин, это больше длительности урока ({minutes} мин). Сократите время этапов или перегенерируйте ход урока.</div>}
            {total < minutes && <p role="alert" className="ds-body-s text-ds-secondary">Сумма этапов {total} мин, а урок длится {minutes} мин. Черновик сохраняется, но для скачивания Word распределите время.</p>}
            {flowOpen && <StagesList plan={plan} update={edit} />}
          </section>
          {flowOpen && <ContentBlock plan={plan} update={edit} />}
        </>}
      </div>
    </div>
  </main>;
}
