import { Plus, RefreshCw, Undo2, LoaderCircle, AlertTriangle, ExternalLink } from 'lucide-react';
import { useRef } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Editable } from '@/components/rich-editor';
import { totalMinutes, type EditorPlan, type EditorStage } from '@/lib/plan-model';

type Update = (fn: (p: EditorPlan) => EditorPlan) => void;

function Card({ children, id, className = '' }: { children: React.ReactNode; id?: string; className?: string }) {
  return <section id={id} className={`rounded-[16px] border border-ds-border bg-card p-6 ${className}`}>{children}</section>;
}

export function PlanEditor({ plan, update, onRegenerate, regenerating, canUndoRegenerate, onUndoRegenerate }: { plan: EditorPlan; update: Update; onRegenerate: () => void; regenerating: boolean; canUndoRegenerate: boolean; onUndoRegenerate: () => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const uploads = useRef(new Map<string, string>());
  const total = totalMinutes(plan);
  const setH = (k: keyof EditorPlan['header']) => (v: string) => update(p => ({ ...p, header: { ...p.header, [k]: v } }));
  const setL = (k: keyof EditorPlan['labels']) => (v: string) => update(p => ({ ...p, labels: { ...p.labels, [k]: v } }));
  const setStage = (id: string, patch: Partial<EditorStage>) => update(p => ({ ...p, stages: p.stages.map(s => s.id === id ? { ...s, ...patch } : s) }));
  const textOnly = (v: string) => v;
  return <div className="plan-editor space-y-5 pt-2">
    <header className="ds-hero">
      <Editable as="h1" label="Тема урока" singleLine value={plan.header.title} onChange={v => setH('title')(textOnly(v))} className="ds-h2 max-w-[960px]" />
      <div className="-mt-4 flex flex-wrap items-center justify-center gap-x-2 ds-body-s text-ds-default">
        <span className="text-ds-link"><Editable as="span" label="Предмет" singleLine value={plan.header.subject} onChange={v => setH('subject')(textOnly(v))} /> <Editable as="span" label="Класс" singleLine value={plan.header.grade} onChange={v => setH('grade')(textOnly(v))} /></span><span aria-hidden>•</span>
        <Editable as="span" label="Тип урока" singleLine value={plan.header.lessonType} onChange={v => setH('lessonType')(textOnly(v))} /><span aria-hidden>•</span>
        <span>{plan.header.durationMinutes} минут</span>
      </div>
      <div className="mx-auto max-w-[800px] text-base leading-6"><span>Цель урока — </span><Editable as="span" label="Цель урока" value={plan.header.goal} onChange={setH('goal')} className="result-rich rich-inline" /></div>
      <div className="flex flex-wrap justify-center gap-2"><button type="button" disabled className="ds-btn ds-btn-white min-w-[220px]">Загрузить запись урока<span className="ds-soon">Скоро</span></button></div>
    </header>

    <Card>
      <div className="mb-4 flex items-center justify-between gap-3">
        <Editable as="h2" label="Заголовок блока материалов" singleLine value={plan.labels.materials} onChange={setL('materials')} className="ds-h4" />
        <button type="button" className="ds-simple-brand" onClick={() => fileRef.current?.click()}><Plus size={20} />Загрузить своё</button>
        <input ref={fileRef} type="file" hidden onChange={e => { const f = e.target.files?.[0]; if (!f) return; const id = `upload-${Date.now()}`; uploads.current.set(id, URL.createObjectURL(f)); update(p => ({ ...p, materials: [...p.materials, { id, title: f.name, note: 'Свой материал учителя', status: 'available' }] })); e.target.value = ''; }} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {plan.materials.map(m => <div key={m.id} className="ds-material-card">
          <Editable as="h3" label={`Название материала ${m.title}`} singleLine value={m.title} onChange={v => update(p => ({ ...p, materials: p.materials.map(x => x.id === m.id ? { ...x, title: textOnly(v) } : x) }))} className="text-base font-medium leading-6" />
          <Editable as="p" label={`Кому и когда нужен: ${m.title}`} value={m.note} onChange={v => update(p => ({ ...p, materials: p.materials.map(x => x.id === m.id ? { ...x, note: textOnly(v) } : x) }))} className="mt-1 flex-1 text-xs text-muted-foreground" />
          <div className="mt-3">{m.status === 'available'
            ? <Button size="sm" variant="secondary" onClick={() => { const url = uploads.current.get(m.id); if (url) window.open(url, '_blank'); else if (m.anchor) document.getElementById(m.anchor)?.scrollIntoView({ behavior: 'smooth' }); else toast('Файл доступен только в том окне, где его загрузили'); }}><ExternalLink />Открыть</Button>
            : <button type="button" disabled className="ds-btn ds-btn-sm ds-btn-secondary">Создать<span className="ds-soon">Скоро</span></button>}</div>
        </div>)}
        <button type="button" disabled className="flex min-h-32 items-center justify-center gap-2 rounded-[12px] border border-dashed text-base text-ds-secondary"><Plus size={20} />Создать ещё<span className="ds-soon">Скоро</span></button>
      </div>
    </Card>

    <Card>
      <Editable as="h2" label="Заголовок блока задач и результатов" singleLine value={plan.labels.tasksAndResults} onChange={setL('tasksAndResults')} className="mb-5 ds-h3" />
      <Editable as="h3" label="Заголовок задач" singleLine value={plan.labels.objectives} onChange={setL('objectives')} className="mb-2 font-semibold" />
      <Editable label="Задачи урока" value={plan.objectives} onChange={v => update(p => ({ ...p, objectives: v }))} className="result-rich text-sm" />
      <Editable as="h3" label="Заголовок результатов" singleLine value={plan.labels.results} onChange={setL('results')} className="mb-2 mt-6 font-semibold" />
      {plan.results.map(r => <div key={r.id} className="mb-4">
        <Editable as="h4" label={`Группа результатов ${r.label}`} singleLine value={r.label} onChange={v => update(p => ({ ...p, results: p.results.map(x => x.id === r.id ? { ...x, label: textOnly(v) } : x) }))} className="mb-1 text-sm font-semibold text-muted-foreground" />
        <Editable label={`${r.label} результаты`} value={r.content} onChange={v => update(p => ({ ...p, results: p.results.map(x => x.id === r.id ? { ...x, content: v } : x) }))} className="result-rich text-sm" />
      </div>)}
      <Editable as="h3" label="Заголовок понятий" singleLine value={plan.labels.concepts} onChange={setL('concepts')} className="mb-2 mt-6 font-semibold" />
      <Editable label="Основные понятия" value={plan.concepts} onChange={v => update(p => ({ ...p, concepts: v }))} className="result-rich text-sm" />
    </Card>

    <Card id="block-stages">
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Editable as="h2" label="Заголовок хода урока" singleLine value={plan.labels.stages} onChange={setL('stages')} className="ds-h3" />
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${total === plan.header.durationMinutes ? 'bg-secondary text-secondary-foreground' : 'bg-destructive text-destructive-foreground'}`}>{total} минут</span>
        <div className="ml-auto flex gap-2">
          {canUndoRegenerate && <Button size="sm" variant="ghost" onClick={onUndoRegenerate}><Undo2 />Отменить замену</Button>}
          <Button size="sm" variant="outline" disabled={regenerating} onClick={onRegenerate}>{regenerating ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}{regenerating ? 'Перегенерируем…' : 'Перегенерировать'}</Button>
        </div>
      </div>
      {total !== plan.header.durationMinutes && <p role="alert" className="-mt-2 mb-5 flex items-center gap-2 text-sm text-destructive"><AlertTriangle size={16} />Сумма этапов {total} мин, а урок длится {plan.header.durationMinutes} мин. Черновик сохраняется, но для скачивания Word исправьте время.</p>}
      <ol className="space-y-7">
        {plan.stages.map((s, i) => <li key={s.id} className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-4">
          <label className="flex items-baseline gap-1 pt-0.5 text-sm text-muted-foreground"><input type="number" min={1} max={45} value={s.minutes} aria-label={`Длительность этапа ${i + 1}, минут`} onChange={e => setStage(s.id, { minutes: Math.max(0, Math.round(Number(e.target.value) || 0)) })} className="w-11 rounded border bg-background px-1 py-0.5 text-right text-foreground" />мин</label>
          <div className="min-w-0 border-l pl-5">
            <div className="flex font-semibold"><span className="mr-1 shrink-0">Этап {i + 1}.</span><Editable as="h3" label={`Название этапа ${i + 1}`} singleLine value={s.title} onChange={v => setStage(s.id, { title: textOnly(v) })} className="min-w-0 flex-1" /></div>
            <div className="mt-1 text-sm"><span className="font-semibold">Цель этапа: </span><Editable as="span" label={`Цель этапа ${i + 1}`} placeholder="Укажите цель этапа" value={s.goal} onChange={v => setStage(s.id, { goal: v })} className="result-rich rich-inline" /></div>
            <h4 className="mt-3 text-sm font-semibold">Действия учителя</h4>
            <Editable label={`Сценарий этапа ${i + 1}`} value={s.scenario} onChange={v => setStage(s.id, { scenario: v })} className="result-rich mt-1 text-sm leading-relaxed" />
            {(['students', 'materials'] as const).map((field, k) => <div key={field} className="mt-3 text-sm">
              <h4 className="font-semibold">{['Действия учеников', 'Материалы'][k]}</h4>
              <Editable label={`${['Действия учеников этапа', 'Материалы этапа'][k]} ${i + 1}`} value={s[field] ?? ''} placeholder="Заполните поле" onChange={v => setStage(s.id, { [field]: v })} className="result-rich mt-1 leading-relaxed" />
            </div>)}
            {i === plan.stages.length - 1 && plan.homework.replace(/<[^>]*>/g, '').trim() && <div id="block-homework" className="mt-4 text-sm">
              <Editable as="h4" label="Заголовок домашнего задания" singleLine value={plan.labels.homework} onChange={setL('homework')} className="mb-1 font-semibold" />
              <Editable label="Домашнее задание" value={plan.homework} onChange={v => update(p => ({ ...p, homework: v }))} className="result-rich leading-relaxed" />
            </div>}
          </div>
        </li>)}
      </ol>
    </Card>

    {plan.content && <Card>
      <Editable as="h2" label="Заголовок заданий и ответов" singleLine value={plan.labels.content} onChange={setL('content')} className="mb-4 text-lg font-bold" />
      <Editable label="Задания и ответы" value={plan.content} onChange={v => update(p => ({ ...p, content: v }))} className="result-rich result-content text-sm" />
    </Card>}

  </div>;
}
