import { LoaderCircle } from 'lucide-react';
import { useState } from 'react';
import { RichView, plainText } from '@/components/ds-controls';
import { ContentBlock, LessonMenu, MaterialsBlock, PlanHeader, StagesList, TasksBlock, planOverTime, type DownloadKind } from '@/components/lesson-blocks';
import { className } from '@/lib/my-lessons';
import { lessonTypeLabel } from '@/lib/lesson-types';
import { totalMinutes, type EditorPlan } from '@/lib/plan-model';

export type LessonInfo = { title: string; subject: string; grade: string; lessonType: string | undefined; durationMinutes: number; goal?: string | undefined };

/** «Страница урока»: hero, materials, tasks block and the lesson flow; while generating, a loader replaces the plan. */
export function LessonView({ info, plan, status, free, onRetry, onEdit, onDownload, onDelete }: { info: LessonInfo; plan: EditorPlan | undefined; status: 'loading' | 'error' | 'ready'; free: boolean; onRetry: () => void; onEdit: () => void; onDownload: (k: DownloadKind) => void; onDelete: () => void }) {
  const [flowOpen, setFlowOpen] = useState(false);
  const ready = status === 'ready' && plan;
  const goal = plan ? plan.header.goal : info.goal ?? '';
  const type = lessonTypeLabel(plan?.header.lessonType ?? info.lessonType);
  const minutes = plan?.header.durationMinutes ?? info.durationMinutes;
  return <main className="pb-12">
    <section className="ds-hero" aria-label="Урок">
      <div className="absolute right-6 top-6 flex gap-2">
        <button type="button" className="ds-btn ds-btn-sm ds-btn-white disabled:!opacity-100 disabled:text-ds-tertiary" disabled={!ready} onClick={onEdit}>Редактировать</button>
        <LessonMenu disabled={!ready} canCard={Boolean(plan?.source)} onDownload={onDownload} onDelete={onDelete} />
      </div>
      <div className="flex w-full max-w-[960px] flex-col items-center gap-2">
        <h1 className="ds-h2 md:px-[190px]">{plan?.header.title ?? info.title}</h1>
        <p className="ds-body-s flex flex-wrap justify-center gap-x-2">
          {!free && <><span className="text-ds-link">{info.subject} {className(info.grade)}</span><span aria-hidden>•</span></>}
          {type && <><span>{type}</span><span aria-hidden>•</span></>}
          <span>{minutes} минут</span>
        </p>
      </div>
      {!free && plainText(goal) && <div className="max-w-[800px] text-base leading-6"><span>Цель урока — </span><RichView html={goal} className="rich-inline inline" /></div>}
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" disabled title="Скоро" className="ds-btn ds-btn-white min-w-[220px] disabled:!opacity-100 disabled:text-ds-tertiary">Загрузить запись урока</button>
        <button type="button" disabled title="Скоро" className={`ds-btn min-w-[220px] disabled:!opacity-100 ${ready ? 'ds-btn-brand' : 'bg-ds-bg-secondary text-ds-tertiary'}`}>Предпросмотр урока</button>
      </div>
    </section>
    <div className="mx-auto flex max-w-[960px] flex-col gap-2 px-4 md:px-0">
      <MaterialsBlock plan={plan} />
      {status === 'loading' && <div className="ds-loader mt-16" role="status" aria-live="polite"><LoaderCircle size={24} aria-hidden className="text-ds-brand motion-safe:animate-spin" />Генерируем цели, задачи и план урока</div>}
      {status === 'error' && <div role="alert" className="mt-12 flex flex-col items-center gap-4 text-center"><p className="text-base leading-6">Не удалось сгенерировать цели, задачи и план урока</p><button type="button" className="ds-btn ds-btn-outline" onClick={onRetry}>Попробовать ещё раз</button></div>}
      {ready && <>
        <div className="mt-2"><TasksBlock plan={plan} withGoal={free} /></div>
        <PlanHeader total={totalMinutes(plan)} over={planOverTime(plan)} open={flowOpen} onToggle={() => setFlowOpen(o => !o)} />
        {flowOpen && <><StagesList plan={plan} /><ContentBlock plan={plan} /></>}
      </>}
    </div>
  </main>;
}
