import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, CheckCircle2, Circle, FileText, Table2, Clipboard, Download, FileJson, LoaderCircle, Sparkles, FolderOpen, CloudOff, Cloud, Bot } from 'lucide-react';
import { LessonSidebar } from '@/components/lesson-sidebar';
import { PlanEditor } from '@/components/plan-editor';
import { FormatToolbar } from '@/components/rich-editor';
import { Toaster } from '@/components/ui/sonner';
import { toast } from 'sonner';
import { TechCard, techCardWordFile } from '@/components/tech-card';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { findLesson, getLessons, lessonPlanId, referenceAvailability, rankLessonsByCurrentDate, lessonDisplayTitle, type Lesson } from '@/lib/lesson-data';
import { planToEditor, toEditorPlan, editorToMarkdown, editorToCardPlan, validateDraft, type EditorPlan } from '@/lib/plan-model';
import { createAutosave, loadDraft, lastOpenedId, forgetLastOpened, type SaveStatus } from '@/lib/plan-storage';
import { requestLessonPlan } from '@/lib/generation-api';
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
  const prepared=useMemo(()=>new Set(available ? getLessons(subject,grade).filter(l=>loadDraft(lessonPlanId(subject,grade,l.lessonNumber))).map(l=>l.lessonNumber) : []),[subject,grade,available,plan,hasDraft]);
  function pickLesson(l:Lesson) { const d=loadDraft(lessonPlanId(subject,grade,l.lessonNumber)); if (d && !loading) { openPlan(d); return; } if (!loading) { openPlan(undefined); setSelected(l); setError(false); } }
  function freeInputNow(): NonNullable<EditorPlan['freeInput']> {
    return { subject, grade, topic: freeTopic.trim(), ...(freeType !== 'auto' ? { lessonType: freeType } : {}), ...(freeGoal.trim() ? { goal: freeGoal.trim() } : {}), ...(freeNotes.trim() ? { notes: freeNotes.trim() } : {}) };
  }
  async function createFreePlan() {
    if (available || loading || freeTopic.trim().length < 3) return;
    const input = freeInputNow();
    setLoading(true);setError(false);openPlan(undefined);
    try { const result=await requestLessonPlan(input); openPlan({...planToEditor(result), id:`free-${Date.now()}`, freeInput:input},true); }
    catch (e) { console.error(e);setError(true); }
    finally {setLoading(false); }
  }
  async function createPlan() {
    if (!available) return createFreePlan();
    if (!selected || loading) return;
    setLoading(true);setError(false);openPlan(undefined);
    try { const result=await requestLessonPlan({subject,grade,lessonNumber:selected.lessonNumber});openPlan(planToEditor(result),true); }
    catch (e) { console.error(e);setError(true); }
    finally {setLoading(false); }
  }
  async function regenerateStages() {
    const current=planRef.current; if (!current || regenerating) return;
    setRegenerating(true);
    try {
      const result=await requestLessonPlan(current.freeInput ?? {subject:current.header.subject,grade:current.header.grade,lessonNumber:current.lessonNumber});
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
  const soon=<span className="ds-soon">Скоро</span>;
  return <div className="min-h-screen bg-background"><Toaster position="top-center"/><FormatToolbar/>
    <header className="ds-header">
      <span className="flex items-center gap-2"><img src={logoMark} alt="" width={36} height={36} className="h-9 w-9 shrink-0" /><span className="ds-body-s font-medium leading-tight">Урок по плану</span></span>
      <nav className="mx-auto flex items-center gap-6" aria-label="Разделы"><span className="ds-nav-item text-ds-tertiary"><Bot size={18} aria-hidden/>ИИ-помощник{soon}</span></nav>
    </header>
    <div className="ds-layout">
    <LessonSidebar subject={subject} grade={grade} available={available} onSubject={v=>{setSubject(v);setSelected(undefined);setError(false);openPlan(undefined);forgetLastOpened();}} onGrade={v=>{setGrade(v);setSelected(undefined);setError(false);openPlan(undefined);forgetLastOpened();}} selected={plan ? plan.lessonNumber : selected?.lessonNumber} prepared={prepared} currentUnit={ranked.current[0]?.unitTopic} onPick={pickLesson} onCreate={()=>{forgetLastOpened();openPlan(undefined);setSelected(undefined);setError(false);}}/>
    <div className="ds-preview">
    {!plan && !loading && <main className="px-4 pb-12 pt-1 md:px-0">
      {available && selected ? <section className="ds-hero" aria-label="Выбранный урок">
        <div className="flex w-full max-w-[960px] flex-col items-center gap-2"><h1 className="ds-h2">{lessonDisplayTitle(selected)}</h1>
          <p className="ds-body-s flex flex-wrap justify-center gap-x-2"><span className="text-ds-link">{subject} · {grade}</span><span aria-hidden>•</span><span>Урок {selected.lessonNumber}</span><span aria-hidden>•</span><span>{selected.lessonType}</span><span aria-hidden>•</span><span>{selected.hours*45} минут</span></p></div>
        <p className="max-w-[800px] text-base leading-6">{selected.unitTopic} · {selected.quarter} четверть, {selected.week} неделя</p>
        <div className="flex flex-wrap justify-center gap-2"><button type="button" disabled className="ds-btn ds-btn-white min-w-[220px]">Загрузить запись урока{soon}</button><button type="button" onClick={createPlan} className="ds-btn ds-btn-brand min-w-[220px]"><Sparkles size={18} aria-hidden/>Сформировать план урока</button></div>
      </section> : available ? <section className="ds-hero" aria-label="Создать план урока"><div className="flex items-center gap-4"><img src={logoMark} alt="" width={52} height={52} className="h-[52px] w-[52px] shrink-0" /><h1 className="ds-h2">Создать план урока</h1></div><p className="max-w-[640px] text-base leading-6">Выберите урок в списке «Мои уроки» — структура и содержание плана будут подготовлены автоматически.</p></section>
      : <section className="ds-hero items-stretch text-left" aria-label="Свободный ввод урока">
        <h1 className="ds-h2 text-center">Создать план урока</h1>
        <p className="text-center text-base leading-6 text-ds-secondary">Справочник для этого предмета и класса пока не подключён — опишите урок сами. Тема обязательна, остальное можно не заполнять.</p>
        <div className="mx-auto grid w-full max-w-[800px] gap-4">
          <div><label htmlFor="free-topic" className="mb-2 block text-sm font-medium">Тема урока</label><Input id="free-topic" value={freeTopic} onChange={e=>{setFreeTopic(e.target.value);setError(false);}} placeholder="Введите тему урока" maxLength={300} className="ds-field !bg-card" /></div>
          <div className="grid gap-4 md:grid-cols-[0.8fr_1.6fr]">
            <div><label className="mb-2 block text-sm font-medium">Тип урока</label><Select value={freeType} onValueChange={setFreeType}><SelectTrigger className="ds-field !bg-card" aria-label="Тип урока"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="auto">Определить автоматически</SelectItem>{FREE_TYPES.map(t=><SelectItem key={t} value={t}>{t.charAt(0).toUpperCase()+t.slice(1)}</SelectItem>)}</SelectContent></Select></div>
            <div><label htmlFor="free-goal" className="mb-2 block text-sm font-medium">Цель урока <span className="font-normal text-ds-secondary">— необязательно</span></label><Input id="free-goal" value={freeGoal} onChange={e=>setFreeGoal(e.target.value)} placeholder="Например: научить находить периметр прямоугольника" maxLength={1000} className="ds-field !bg-card" /></div>
          </div>
          <div><label htmlFor="free-notes" className="mb-2 block text-sm font-medium">Что учесть <span className="font-normal text-ds-secondary">— необязательно</span></label><Textarea id="free-notes" value={freeNotes} onChange={e=>setFreeNotes(e.target.value)} placeholder="Учебник, что уже изучено, понятия, формы работы" maxLength={3000} rows={3} className="rounded-[10px] border-0 bg-card text-base" /></div>
          <div className="flex justify-center"><button type="button" disabled={freeTopic.trim().length < 3} onClick={createPlan} className="ds-btn ds-btn-brand min-w-[220px]"><Sparkles size={18} aria-hidden/>Сформировать план урока</button></div>
        </div>
      </section>}
      <div className="mx-auto mt-6 flex max-w-[960px] flex-wrap items-center gap-3">
        {hasDraft && selected && <button type="button" className="ds-btn ds-btn-sm ds-btn-secondary" onClick={()=>{const d=loadDraft(lessonPlanId(subject,grade,selected.lessonNumber)); if (d) openPlan(d);}}><FolderOpen size={16}/>Открыть сохранённый план</button>}
        <button type="button" className="ds-btn ds-btn-sm ds-btn-secondary" onClick={()=>fileRef.current?.click()}><FolderOpen size={16}/>Открыть файл плана</button><input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={e=>{const f=e.target.files?.[0]; if (f) void openFile(f); e.target.value='';}}/>
      </div>
      {error && <div role="alert" className="mx-auto mt-5 flex max-w-[960px] flex-wrap items-center gap-3 text-sm text-destructive">Не удалось сформировать план. Попробуйте ещё раз.<Button variant="outline" size="sm" onClick={createPlan}>Повторить</Button></div>}
    </main>}
     {loading && <main className="px-4 py-8 md:px-[68px]">
       <div className="mb-8"><div className="flex items-center gap-3 text-primary"><LoaderCircle className="size-6 shrink-0 motion-safe:animate-spin"/><h1 className="ds-h4">Формируем план урока…</h1></div><p className="ds-body-s mt-2 text-ds-secondary">{available && selected ? `Урок ${selected.lessonNumber} · ${lessonDisplayTitle(selected)}` : freeTopic}</p></div>
       <div className="mb-10 max-w-xl border-y border-border py-5" aria-label="Состояние формирования плана">
         <div className="flex items-center gap-3 py-2 text-sm"><CheckCircle2 className="size-5 shrink-0 text-primary" aria-hidden="true"/><span>Тема урока выбрана</span></div>
         <div className="flex items-center gap-3 py-2 text-sm font-medium" role="status" aria-live="polite"><LoaderCircle className="size-5 shrink-0 text-primary motion-safe:animate-spin" aria-hidden="true"/><span>Составляем план и задания</span></div>
         <div className="flex items-center gap-3 py-2 text-sm text-ds-secondary"><Circle className="size-5 shrink-0" aria-hidden="true"/><span>Далее — проверка структуры и 45 минут</span></div>
       </div>
       <Skeleton className="mb-4 h-10 w-3/4"/><Skeleton className="mb-10 h-5 w-1/2"/>{Array.from({length:4},(_,i)=><div key={i} className="mb-10"><Skeleton className="mb-5 h-7 w-1/3"/><Skeleton className="mb-3 h-4 w-full"/><Skeleton className="h-4 w-2/3"/></div>)}
     </main>}
      {plan && <main className="px-4 pb-20 pt-3 md:px-6">
        <div className="flex flex-wrap items-center gap-2 border-b pb-3">
          <Button variant="ghost" className="-ml-3 text-muted-foreground" onClick={()=>{forgetLastOpened();openPlan(undefined);setCopied(false);}}><ArrowLeft/>Изменить урок</Button>
          <span className="flex items-center gap-1.5 text-sm text-muted-foreground" role="status" aria-live="polite">{saveStatus==='saving' && <><LoaderCircle size={15} className="animate-spin"/>Сохранение…</>}{saveStatus==='saved' && <><Cloud size={15}/>Сохранено</>}{saveStatus==='error' && <span className="flex items-center gap-2 text-destructive"><CloudOff size={15}/>Не удалось сохранить. Правки на странице не потеряны.<Button size="sm" variant="outline" onClick={()=>autosave.retry()}>Повторить</Button></span>}</span>
          <div className="ml-auto inline-flex rounded-[10px] bg-secondary p-1" role="tablist" aria-label="Режим просмотра"><Button role="tab" aria-selected={mode==='plan'} size="sm" variant={mode==='plan'?'default':'ghost'} onClick={()=>setMode('plan')}><FileText/>План урока</Button><Button role="tab" aria-selected={mode==='card'} size="sm" variant={mode==='card'?'default':'ghost'} disabled={!plan.source} onClick={()=>{current();setMode('card');}}><Table2/>Технологическая карта</Button></div>
        </div>
        {mode==='plan' ? <div className="mt-4 flex flex-wrap gap-2"><Button onClick={downloadWord}><Download/>Скачать план урока (Word)</Button><Button variant="outline" onClick={async()=>{await navigator.clipboard.writeText(editorToMarkdown(current()));setCopied(true);setTimeout(()=>setCopied(false),2000);}}>{copied?<Check/>:<Clipboard/>}{copied?'Скопировано':'Скопировать'}</Button><Button variant="outline" onClick={()=>download(`urok-${plan.lessonNumber}.md`,editorToMarkdown(current()),'text/markdown;charset=utf-8')}><Download/>Скачать Markdown</Button><Button variant="outline" onClick={()=>download(`urok-${plan.lessonNumber}.json`,JSON.stringify(current(),null,2),'application/json;charset=utf-8')}><FileJson/>Скачать JSON</Button></div>
          : plan.source && <div className="mt-4 flex flex-wrap gap-2"><Button variant="outline" onClick={async()=>{const card=editorToCardPlan(current());if(card) download(`tekhkarta-${plan.lessonNumber}.doc`,await techCardWordFile(card));}}><Download/>Скачать технологическую карту (Word)</Button></div>}
        {mode==='card' && plan.source ? <div className="mt-6"><TechCard plan={editorToCardPlan(plan) ?? plan.source}/></div> : <div className="mx-auto mt-5 max-w-4xl"><PlanEditor plan={plan} update={update} onRegenerate={regenerateStages} regenerating={regenerating} canUndoRegenerate={Boolean(previousStages)} onUndoRegenerate={()=>{ const prev=previousStages; if (prev) { update(p=>({...p,stages:prev})); setPreviousStages(undefined); } }}/></div>}
    </main>}
    </div>
    </div>
  </div>;
}
