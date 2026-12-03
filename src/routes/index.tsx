import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, CheckCircle2, ChevronDown, Circle, FileText, Table2, Clipboard, Download, FileJson, LoaderCircle, Sparkles, FolderOpen, CloudOff, Cloud } from 'lucide-react';
import { PlanEditor } from '@/components/plan-editor';
import { FormatToolbar } from '@/components/rich-editor';
import { Toaster } from '@/components/ui/sonner';
import { toast } from 'sonner';
import { TechCard, techCardWordFile } from '@/components/tech-card';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandInput, CommandList, CommandEmpty, CommandGroup, CommandItem } from '@/components/ui/command';
import { Skeleton } from '@/components/ui/skeleton';
import { findLesson, lessonPlanId, subjects, grades, referenceAvailability, rankLessonsByCurrentDate, lessonDisplayTitle, type Lesson } from '@/lib/lesson-data';
import { planToEditor, toEditorPlan, editorToMarkdown, editorToCardPlan, validateDraft, type EditorPlan } from '@/lib/plan-model';
import { createAutosave, loadDraft, lastOpenedId, forgetLastOpened, type SaveStatus } from '@/lib/plan-storage';
import { generateLessonPlan, generateFreeLessonPlan } from '@/lib/generate-plan.functions';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

const FREE_TYPES = ['урок открытия нового знания', 'урок закрепления знаний', 'урок применения знаний', 'урок контроля'];
import logoMark from '@/assets/logo-book-steps.png';

export const Route = createFileRoute('/')({
  head: () => ({meta: [
    {title:'Создать план урока — Урок по плану'},
    {name:'description',content:'Планы уроков математики для 6 класса и алгебры для 7–9 классов по тематическим справочникам: задания, ход урока и домашняя работа.'},
    {property:'og:title',content:'Создать план урока — Урок по плану'},
    {property:'og:description',content:'Выберите тему из тематического планирования и получите содержательный план урока.'},
    {property:'og:type',content:'website'},
    {name:'twitter:card',content:'summary_large_image'},
  ]}),
  component: Index,
});

function TopicPicker({value, onChange, ranked}: {value:Lesson|undefined;onChange:(lesson:Lesson)=>void;ranked:ReturnType<typeof rankLessonsByCurrentDate>}) {
  const [open,setOpen] = useState(false);
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild><Button variant="outline" role="combobox" aria-expanded={open} className="h-12 w-full justify-between text-left font-normal shadow-none min-w-0">
       <span className="truncate">{value ? `Урок ${value.lessonNumber} · ${lessonDisplayTitle(value)}` : 'Выберите тему'}</span><ChevronDown className="ml-2 shrink-0 opacity-50" />
    </Button></PopoverTrigger>
    <PopoverContent align="start" className="w-(--radix-popover-trigger-width) p-0 min-w-[min(90vw,470px)]">
      <Command filter={(item, search) => item.toLocaleLowerCase('ru').includes(search.toLocaleLowerCase('ru')) ? 1 : 0}>
        <CommandInput placeholder="Номер или название урока..." aria-label="Поиск урока" />
        <CommandList className="max-h-[340px]"><CommandEmpty>Уроки не найдены</CommandEmpty>
          {([['Актуально сейчас',ranked.current],['Темы уроков',ranked.all]] as const).map(([heading,items]) => items.length > 0 && <CommandGroup key={heading} heading={heading}>
             {items.map(l => <CommandItem key={l.lessonNumber} value={`${l.lessonNumber} ${l.lessonTopic} ${l.unitTopic}`} onSelect={() => {onChange(l);setOpen(false);}} className="flex items-start gap-3 py-3 cursor-pointer">
              <span className="flex h-7 w-8 shrink-0 items-center justify-center rounded bg-secondary text-xs font-semibold text-secondary-foreground">{l.lessonNumber}</span>
                <span className="min-w-0 flex-1"><span className="block text-sm leading-snug">{lessonDisplayTitle(l)}</span><span className="mt-1 block text-xs text-muted-foreground">{l.unitTopic} · {l.lessonType}</span></span>
              {value?.lessonNumber===l.lessonNumber && <Check className="shrink-0 text-primary" />}
            </CommandItem>)}
          </CommandGroup>)}
        </CommandList>
      </Command>
    </PopoverContent>
  </Popover>;
}
function download(name:string, content:string|Blob, type=''):void {
  const url=URL.createObjectURL(typeof content==='string' ? new Blob([content],{type}) : content);
  const anchor=document.createElement('a');anchor.href=url;anchor.download=name;anchor.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function Index() {
  const [subject,setSubject]=useState('Математика');
  const [grade,setGrade]=useState('6 класс');
  const [selected,setSelected]=useState<Lesson>();
  const [plan,setPlanState]=useState<EditorPlan>();
  const planRef=useRef<EditorPlan|undefined>(undefined);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState(false);
  const [copied,setCopied]=useState(false);
  const [mode,setMode]=useState<'plan'|'card'>('plan');
  const [saveStatus,setSaveStatus]=useState<SaveStatus>('idle');
  const [regenerating,setRegenerating]=useState(false);
  const [previousStages,setPreviousStages]=useState<EditorPlan['stages']>();
  const [hasDraft,setHasDraft]=useState(false);
  const [freeTopic,setFreeTopic]=useState('');
  const [freeType,setFreeType]=useState('auto');
  const [freeGoal,setFreeGoal]=useState('');
  const [freeNotes,setFreeNotes]=useState('');
  const autosave=useMemo(()=>createAutosave(setSaveStatus),[]);
  const fileRef=useRef<HTMLInputElement>(null);
  const ranked=useMemo(()=>rankLessonsByCurrentDate(new Date(),grade,subject),[grade,subject]);
  const available=Boolean(referenceAvailability[subject]?.[grade]);
  function openPlan(next:EditorPlan|undefined, save=false) {
    planRef.current=next;setPlanState(next);setPreviousStages(undefined);setMode('plan');
    if (next) { setSubject(next.header.subject); setGrade(next.header.grade); const ref=findLesson(next.header.subject,next.header.grade,next.lessonNumber); setSelected(ref); if (save) autosave.now(next); else setSaveStatus('saved'); }
  }
  const update=(fn:(p:EditorPlan)=>EditorPlan)=>{ if (!planRef.current) return; const next=fn(planRef.current); planRef.current=next; setPlanState(next); autosave.schedule(next); };
  useEffect(()=>{ const id=lastOpenedId(); const draft=id ? loadDraft(id) : null; if (draft) openPlan(draft); },[]);
  useEffect(() => { window.addEventListener('pagehide', autosave.flush); return () => window.removeEventListener('pagehide', autosave.flush); }, [autosave]);
  useEffect(()=>{ setHasDraft(Boolean(selected && loadDraft(lessonPlanId(subject,grade,selected.lessonNumber)))); },[selected,plan,subject,grade]);
  function freeInputNow(): NonNullable<EditorPlan['freeInput']> {
    return { subject, grade, topic: freeTopic.trim(), ...(freeType !== 'auto' ? { lessonType: freeType } : {}), ...(freeGoal.trim() ? { goal: freeGoal.trim() } : {}), ...(freeNotes.trim() ? { notes: freeNotes.trim() } : {}) };
  }
  async function createFreePlan() {
    if (available || loading || freeTopic.trim().length < 3) return;
    const input = freeInputNow();
    setLoading(true);setError(false);openPlan(undefined);
    try { const result=await generateFreeLessonPlan({data:input}); openPlan({...planToEditor(result), id:`free-${Date.now()}`, freeInput:input},true); }
    catch (e) { console.error(e);setError(true); }
    finally {setLoading(false); }
  }
  async function createPlan() {
    if (!available) return createFreePlan();
    if (!selected || loading) return;
    setLoading(true);setError(false);openPlan(undefined);
    try { const result=await generateLessonPlan({data:{subject,grade,lessonNumber:selected.lessonNumber}});openPlan(planToEditor(result),true); }
    catch (e) { console.error(e);setError(true); }
    finally {setLoading(false); }
  }
  async function regenerateStages() {
    const current=planRef.current; if (!current || regenerating) return;
    setRegenerating(true);
    try {
      const result=current.freeInput ? await generateFreeLessonPlan({data:current.freeInput}) : await generateLessonPlan({data:{subject:current.header.subject,grade:current.header.grade,lessonNumber:current.lessonNumber}});
      const fresh=planToEditor(result);
      setPreviousStages(planRef.current?.stages);
      update(p=>({...p, stages:fresh.stages, source: p.source ? {...p.source, lessonStages:result.lessonStages} : result}));
      toast.success('Ход урока обновлён. Остальные блоки не изменились.');
    } catch (e) { console.error(e); toast.error('Не удалось перегенерировать ход урока. Текущая версия сохранена — можно продолжать работу.'); }
    finally { setRegenerating(false); }
  }
  function current(): EditorPlan {
    document.querySelectorAll('[data-rich]').forEach(el => el.dispatchEvent(new Event('flush-plan-field')));
    const latest = planRef.current;
    if (!latest) throw new Error('План не открыт');
    return structuredClone(latest);
  }
  async function downloadWord() {
    const p=current(); const errors=validateDraft(p);
    if (errors.length) { toast.error(`Перед скачиванием исправьте: ${errors.join('; ')}`); document.getElementById('block-stages')?.scrollIntoView({behavior:'smooth'}); return; }
    const { planDocxBlob }=await import('@/lib/plan-docx');
    download(`plan-uroka-${p.lessonNumber}.docx`, await planDocxBlob(p));
  }
  async function openFile(file:File) {
    try { openPlan(toEditorPlan(JSON.parse(await file.text())),true); toast.success('План открыт'); }
    catch { toast.error('Не удалось открыть файл: это не план урока'); }
  }
  return <div className="app-frame min-h-screen bg-page-surround"><Toaster position="top-center"/><FormatToolbar/>
    <div className="app-shell">
    <header className="shell-steps" aria-label="Этапы работы"><span className="step-complete"><span className="step-dot">✓</span>Выбор урока</span><span className="step-line" aria-hidden="true"></span><span className={plan || loading ? 'step-active' : 'step-future'}><span className="step-dot">2</span>План урока</span><span className="step-line" aria-hidden="true"></span><span className="step-future"><span className="step-dot">3</span>Материалы для урока</span></header>
    {!plan && !loading && <main className="work-surface px-5 pb-16 pt-9 md:px-9 md:pt-11">
      <div className="max-w-3xl"><div className="flex items-center gap-4"><img src={logoMark} alt="" width={52} height={52} className="h-[52px] w-[52px] shrink-0" /><h1 className="font-display text-3xl font-bold leading-tight md:text-4xl">Создать план урока</h1></div><p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">Выберите урок из тематического планирования — структура и содержание плана будут подготовлены автоматически.</p></div>
      <section className="mt-9 border-y border-border py-7" aria-label="Выбор урока">
        <div className="grid gap-5 md:grid-cols-[1fr_0.7fr_1.65fr]">
          <div><label className="mb-2 block text-sm font-semibold">Предмет</label><Select value={subject} onValueChange={v=>{setSubject(v);setSelected(undefined);setError(false);}}><SelectTrigger className="h-12 bg-card"><SelectValue /></SelectTrigger><SelectContent className="max-h-80">{subjects.map(s=><SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent></Select></div>
          <div><label className="mb-2 block text-sm font-semibold">Класс</label><Select value={grade} onValueChange={v=>{setGrade(v);setSelected(undefined);setError(false);}}><SelectTrigger className="h-12 bg-card"><SelectValue /></SelectTrigger><SelectContent>{grades.map(g=><SelectItem key={g} value={g}>{g}</SelectItem>)}</SelectContent></Select></div>
          <div><label className="mb-2 block text-sm font-semibold">Тема урока</label>{available ? <TopicPicker value={selected} onChange={l=>{setSelected(l);setError(false);}} ranked={ranked}/> : <Input id="free-topic" aria-label="Тема урока" value={freeTopic} onChange={e=>{setFreeTopic(e.target.value);setError(false);}} placeholder="Введите тему урока" maxLength={300} className="h-12 bg-card" />}</div>
        </div>
        {!available && <div className="mt-5"><p className="text-sm text-muted-foreground">Справочник для этого предмета и класса пока не подключён — опишите урок сами. Тема обязательна, остальное можно не заполнять.</p>
          <div className="mt-5 grid gap-5 md:grid-cols-[0.8fr_1.6fr]">
            <div><label className="mb-2 block text-sm font-semibold">Тип урока</label><Select value={freeType} onValueChange={setFreeType}><SelectTrigger className="h-12 bg-card" aria-label="Тип урока"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="auto">Определить автоматически</SelectItem>{FREE_TYPES.map(t=><SelectItem key={t} value={t}>{t.charAt(0).toUpperCase()+t.slice(1)}</SelectItem>)}</SelectContent></Select></div>
            <div><label htmlFor="free-goal" className="mb-2 block text-sm font-semibold">Цель урока <span className="font-normal text-muted-foreground">— необязательно</span></label><Input id="free-goal" value={freeGoal} onChange={e=>setFreeGoal(e.target.value)} placeholder="Например: научить находить периметр прямоугольника" maxLength={1000} className="h-12 bg-card" /></div>
          </div>
          <div className="mt-5"><label htmlFor="free-notes" className="mb-2 block text-sm font-semibold">Что учесть <span className="font-normal text-muted-foreground">— необязательно</span></label><Textarea id="free-notes" value={freeNotes} onChange={e=>setFreeNotes(e.target.value)} placeholder="Учебник, что уже изучено, понятия, формы работы" maxLength={3000} rows={3} className="bg-card" /></div>
        </div>}
        {available && selected && <div className="mt-6 flex flex-wrap items-center gap-2 text-sm text-muted-foreground"><span className="rounded bg-secondary px-2 py-1 font-semibold text-secondary-foreground">Урок {selected.lessonNumber}</span><span>{selected.lessonType}</span><span aria-hidden="true">·</span><span>{selected.quarter} четверть, {selected.week} неделя</span></div>}
        <div className="mt-8 flex flex-wrap items-center gap-5"><Button size="lg" disabled={available ? !selected : freeTopic.trim().length < 3} onClick={createPlan} className="h-12 px-6"><Sparkles size={17}/>Сформировать план урока</Button>{hasDraft && selected && <Button size="lg" variant="outline" className="h-12" onClick={()=>{const d=loadDraft(lessonPlanId(subject,grade,selected.lessonNumber)); if (d) openPlan(d);}}><FolderOpen size={17}/>Открыть сохранённый план</Button>}<Button size="lg" variant="ghost" className="h-12" onClick={()=>fileRef.current?.click()}><FolderOpen size={17}/>Открыть файл плана</Button><input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={e=>{const f=e.target.files?.[0]; if (f) void openFile(f); e.target.value='';}}/><span className="text-sm text-muted-foreground">{!available ? `45 минут · ${subject} · ${grade}` : selected ? `${selected.hours*45} минут · ${subject} · ${grade}` : 'Выберите предмет, класс и тему урока.'}</span></div>
        {error && <div role="alert" className="mt-5 flex flex-wrap items-center gap-3 text-sm text-destructive">Не удалось сформировать план. Попробуйте ещё раз.<Button variant="outline" size="sm" onClick={createPlan}>Повторить</Button></div>}
      </section>
       {available && !ranked.isVacation && <section className="mt-10"><div className="mb-5 flex items-center justify-between gap-4"><div><h2 className="font-display text-xl font-bold">Актуально по плану</h2><p className="mt-1 text-sm text-muted-foreground">Темы текущей учебной недели</p></div><span className="text-xs text-muted-foreground">{ranked.current.length} уроков</span></div><div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{ranked.current.map(l=><Button key={l.lessonNumber} variant="outline" onClick={()=>setSelected(l)} className={`h-auto min-h-28 w-full items-start justify-start whitespace-normal border bg-card p-5 text-left shadow-none transition-colors hover:border-primary/40 ${selected?.lessonNumber===l.lessonNumber ? 'border-primary bg-secondary' : ''}`}><div className="flex w-full flex-col items-start gap-2"><span className="text-xs font-semibold text-primary">УРОК {l.lessonNumber} <span className="text-muted-foreground">· {l.week} НЕДЕЛЯ</span></span><span className="line-clamp-2 text-sm font-semibold leading-relaxed text-foreground">{lessonDisplayTitle(l)}</span></div></Button>)}</div></section>}
    </main>}
     {loading && <main className="work-surface px-5 py-12 md:px-9">
       <div className="mb-8"><div className="flex items-center gap-3 text-primary"><Sparkles className="shrink-0 motion-safe:animate-pulse"/><h1 className="font-display text-xl font-bold">Формируем план урока…</h1></div><p className="mt-2 text-sm text-muted-foreground">{available && selected ? `Урок ${selected.lessonNumber} · ${lessonDisplayTitle(selected)}` : freeTopic}</p></div>
       <div className="mb-10 max-w-xl border-y border-border py-5" aria-label="Состояние формирования плана">
         <div className="flex items-center gap-3 py-2 text-sm text-foreground"><CheckCircle2 className="size-5 shrink-0 text-primary" aria-hidden="true"/><span>Тема урока выбрана</span></div>
         <div className="flex items-center gap-3 py-2 text-sm font-medium text-foreground" role="status" aria-live="polite"><LoaderCircle className="size-5 shrink-0 text-primary motion-safe:animate-spin" aria-hidden="true"/><span>Составляем план и задания</span></div>
         <div className="flex items-center gap-3 py-2 text-sm text-muted-foreground"><Circle className="size-5 shrink-0" aria-hidden="true"/><span>Далее — проверка структуры и 45 минут</span></div>
       </div>
       <Skeleton className="mb-4 h-10 w-3/4"/><Skeleton className="mb-10 h-5 w-1/2"/>{Array.from({length:5},(_,i)=><div key={i} className="mb-10"><Skeleton className="mb-5 h-7 w-1/3"/><Skeleton className="mb-3 h-4 w-full"/><Skeleton className="mb-3 h-4 w-5/6"/><Skeleton className="h-4 w-2/3"/></div>)}
     </main>}
      {plan && <main className="work-surface px-5 pb-20 pt-5 md:px-9">
        <div className="flex flex-wrap items-center gap-2 border-b pb-4">
          <Button variant="ghost" className="-ml-3 text-muted-foreground" onClick={()=>{forgetLastOpened();openPlan(undefined);setCopied(false);}}><ArrowLeft/>Изменить урок</Button>
          <span className="flex items-center gap-1.5 text-sm text-muted-foreground" role="status" aria-live="polite">{saveStatus==='saving' && <><LoaderCircle size={15} className="animate-spin"/>Сохранение…</>}{saveStatus==='saved' && <><Cloud size={15}/>Сохранено</>}{saveStatus==='error' && <span className="flex items-center gap-2 text-destructive"><CloudOff size={15}/>Не удалось сохранить. Правки на странице не потеряны.<Button size="sm" variant="outline" onClick={()=>autosave.retry()}>Повторить</Button></span>}</span>
          <div className="ml-auto inline-flex rounded-md border bg-card p-1" role="tablist" aria-label="Режим просмотра"><Button role="tab" aria-selected={mode==='plan'} size="sm" variant={mode==='plan'?'default':'ghost'} onClick={()=>setMode('plan')}><FileText/>План урока</Button><Button role="tab" aria-selected={mode==='card'} size="sm" variant={mode==='card'?'default':'ghost'} disabled={!plan.source} onClick={()=>{current();setMode('card');}}><Table2/>Технологическая карта</Button></div>
        </div>
        {mode==='plan' ? <div className="mt-4 flex flex-wrap gap-2"><Button onClick={downloadWord}><Download/>Скачать план урока (Word)</Button><Button variant="outline" onClick={async()=>{await navigator.clipboard.writeText(editorToMarkdown(current()));setCopied(true);setTimeout(()=>setCopied(false),2000);}}>{copied?<Check/>:<Clipboard/>}{copied?'Скопировано':'Скопировать'}</Button><Button variant="outline" onClick={()=>download(`urok-${plan.lessonNumber}.md`,editorToMarkdown(current()),'text/markdown;charset=utf-8')}><Download/>Скачать Markdown</Button><Button variant="outline" onClick={()=>download(`urok-${plan.lessonNumber}.json`,JSON.stringify(current(),null,2),'application/json;charset=utf-8')}><FileJson/>Скачать JSON</Button></div>
          : plan.source && <div className="mt-4 flex flex-wrap gap-2"><Button variant="outline" onClick={async()=>{const card=editorToCardPlan(current());if(card) download(`tekhkarta-${plan.lessonNumber}.doc`,await techCardWordFile(card));}}><Download/>Скачать технологическую карту (Word)</Button></div>}
        {mode==='card' && plan.source ? <div className="mt-6"><TechCard plan={editorToCardPlan(plan) ?? plan.source}/></div> : <div className="mx-auto mt-5 max-w-4xl"><PlanEditor plan={plan} update={update} onRegenerate={regenerateStages} regenerating={regenerating} canUndoRegenerate={Boolean(previousStages)} onUndoRegenerate={()=>{ const prev=previousStages; if (prev) { update(p=>({...p,stages:prev})); setPreviousStages(undefined); } }}/></div>}
    </main>}
    </div>
  </div>;
}
