import { createFileRoute } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, Braces, ChevronDown, Infinity as InfinityIcon } from 'lucide-react';
import { toast } from 'sonner';
import { AssistantPanel, AssistantReviewBar, type AssistantRating, type ChatEntry } from '@/components/assistant-panel';
import { CreateLessonDialog, type CreateLessonInitial, type CreateLessonRequest } from '@/components/create-lesson-dialog';
import { plainText } from '@/components/ds-controls';
import type { DownloadKind } from '@/components/lesson-blocks';
import { LessonSidebar } from '@/components/lesson-sidebar';
import { LessonView, type LessonInfo } from '@/components/lesson-view';
import { ModelTraceSheet } from '@/components/model-trace-sheet';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { FormatToolbar } from '@/components/rich-editor';
import { techCardWordFile } from '@/components/tech-card';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Toaster } from '@/components/ui/sonner';
import { useLessons } from '@/hooks/use-lessons';
import { ASSISTANT_HISTORY_LIMIT, type AssistantPlan } from '@/lib/assistant-contract';
import { applyAssistantPlan, buildSelection, editorToAssistantPlan, type PlanChanges, type PlanFragment } from '@/lib/assistant-plan';
import { requestAssistant, requestLessonPlan, type GenerationInput } from '@/lib/generation-api';
import { findLesson, lessonDisplayTitle, lessonPlanId, type Lesson } from '@/lib/lesson-data';
import { DEFAULT_DURATION, stagesByType } from '@/lib/lesson-plan';
import { DEFAULT_GENERATION_MODEL } from '@/lib/generation-models';
import { COMBINED_LESSON_TYPE, lessonTypeKey, lessonTypeLabel } from '@/lib/lesson-types';
import { saveTrace } from '@/lib/model-trace';
import { loadMyLessons, removeLesson, saveMyLessons, upsertLesson, type MyLesson, type MyLessonsStore } from '@/lib/my-lessons';
import { editorToCardPlan, editorToMarkdown, editorToPlanJson, planToEditor, validateDraft, type EditorPlan } from '@/lib/plan-model';
import { createAutosave, deleteDraft, hasDraft, listDraftIds, loadDraft, saveDraft } from '@/lib/plan-storage';
import aiOrb from '@/assets/ai-orb.webp.asset.json';
import avatar from '@/assets/avatar.png.asset.json';
import logo from '@/assets/logo-ap.png.asset.json';

export const Route = createFileRoute('/')({
  head: () => ({ meta: [
    { title: 'Мои уроки — Ассистент преподавателя' },
    { name: 'description', content: 'Создание урока по тематическому плану или своей теме: цель, задачи, результаты, понятия и ход урока.' },
    { property: 'og:title', content: 'Мои уроки — Ассистент преподавателя' },
    { property: 'og:description', content: 'Создайте урок и получите цель, задачи и план урока.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary_large_image' },
  ] }),
  component: Index,
});

type Active = { id: string; info: LessonInfo; free: boolean };
type AssistantReview = { before: AssistantPlan; proposed: AssistantPlan; changes: PlanChanges; rating?: AssistantRating };

function download(name: string, content: string | Blob, type = '') {
  const url = URL.createObjectURL(typeof content === 'string' ? new Blob([content], { type }) : content);
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
/** Every generation keeps its model request and answer for the prototype's «Обмен с моделью» drawer. */
const ask = (id: string, input: GenerationInput) => requestLessonPlan(input, trace => saveTrace(id, trace));
/** Removes the retired prompt selector from old drafts and keeps their previous Luna model. */
const latestInput = <T extends GenerationInput>(input: T): T => {
  const next = { ...input, model: input.model ?? DEFAULT_GENERATION_MODEL } as T & { promptVersion?: string };
  delete next.promptVersion;
  return next;
};
const freeTypeInput = (type: string | undefined) => {
  if (!type) return {};
  const key = lessonTypeKey(type) ?? (type in stagesByType || type === COMBINED_LESSON_TYPE ? type : undefined);
  return key ? { lessonType: key } : { notes: `Тип урока, выбранный учителем: «${type}».` };
};

function Index() {
  const [store, setStore] = useState<MyLessonsStore>({ lessons: [] });
  const [cur, setCur] = useState<{ subject?: string | undefined; grade?: string | undefined }>({});
  const [active, setActive] = useState<Active>();
  const [plan, setPlanState] = useState<EditorPlan>();
  const planRef = useRef<EditorPlan | undefined>(undefined);
  const [generating, setGenerating] = useState<Set<string>>(new Set());
  const [failed, setFailed] = useState<Set<string>>(new Set());
  const requests = useRef(new Map<string, GenerationInput>());
  const [dialog, setDialog] = useState<CreateLessonInitial>();
  const [regenerating, setRegenerating] = useState(false);
  const [adapting, setAdapting] = useState(false);
  const [editorKey, setEditorKey] = useState(0);
  const [previousStages, setPreviousStages] = useState<EditorPlan['stages']>();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [traceOpen, setTraceOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  /** Dialogues with the assistant, one per lesson, for this visit. */
  const [chats, setChats] = useState<Record<string, ChatEntry[]>>({});
  const [fragments, setFragments] = useState<PlanFragment[]>([]);
  const [assistantBusy, setAssistantBusy] = useState<string>();
  const [reviews, setReviews] = useState<Record<string, AssistantReview>>({});
  const [draftTick, setDraftTick] = useState(0);
  const autosave = useMemo(() => createAutosave(s => { if (s === 'error') toast.error('Не удалось сохранить изменения. Правки на странице не потеряны.'); if (s === 'saved') setDraftTick(t => t + 1); }), []);
  const activeId = useRef<string | undefined>(undefined);
  // Keeps the open class's thematic plan loaded for titles, retries and adaptation.
  useLessons(cur.subject, cur.grade);

  const commitStore = useCallback((fn: (s: MyLessonsStore) => MyLessonsStore) => setStore(s => { const next = fn(s); saveMyLessons(next); return next; }), []);
  const setPlan = (next: EditorPlan | undefined) => { planRef.current = next; setPlanState(next); };
  const clearReview = (id: string) => setReviews(all => {
    if (!all[id]) return all;
    const next = { ...all }; delete next[id]; return next;
  });

  useEffect(() => {
    // Register drafts made before «Мои уроки» existed, then open the last class.
    let s = loadMyLessons();
    for (const id of listDraftIds()) {
      if (s.lessons.some(l => l.id === id)) continue;
      const d = loadDraft(id); if (!d) continue;
      s = upsertLesson(s, { id, subject: d.header.subject, grade: d.header.grade, title: plainText(d.header.title), lessonNumber: d.freeInput ? undefined : d.lessonNumber || undefined, createdAt: Date.now() });
    }
    saveMyLessons(s); setStore(s);
    const last = s.last ?? (s.lessons.at(-1) && { subject: s.lessons.at(-1)!.subject, grade: s.lessons.at(-1)!.grade });
    if (last) setCur(last); else setDialog({});
  }, []);
  useEffect(() => { window.addEventListener('pagehide', autosave.flush); return () => window.removeEventListener('pagehide', autosave.flush); }, [autosave]);

  const isPrepared = useCallback((id: string) => hasDraft(id), [draftTick, store]); // eslint-disable-line react-hooks/exhaustive-deps
  const planIdOf = useCallback((l: Lesson) => lessonPlanId(l.subject, l.grade, l.lessonNumber), []);

  function infoOf(p: EditorPlan): LessonInfo {
    return { title: p.header.title, subject: p.header.subject, grade: p.header.grade, lessonType: p.header.lessonType, durationMinutes: p.header.durationMinutes, goal: p.header.goal };
  }
  function show(id: string, info: LessonInfo, free: boolean) {
    autosave.flush();
    activeId.current = id; setActive({ id, info, free }); setPreviousStages(undefined); setFragments([]);
    const d = loadDraft(id); setPlan(d ?? undefined);
    setCur({ subject: info.subject, grade: info.grade });
  }
  async function generate(id: string, input: GenerationInput) {
    const request = latestInput(input);
    requests.current.set(id, request);
    setGenerating(g => new Set(g).add(id)); setFailed(f => { const n = new Set(f); n.delete(id); return n; });
    try {
      const result = await ask(id, request);
      clearReview(id);
      // The base plan is a one-off snapshot for this request; drafts keep only the parameters.
      const { basePlan: _basePlan, attachmentText: _attachmentText, ...stored } = request as GenerationInput & { basePlan?: unknown };
      const fresh: EditorPlan = { ...planToEditor(result), id, generationInput: stored as GenerationInput, ...('topic' in stored ? { freeInput: stored, lessonNumber: 0 } : {}) };
      if ('topic' in input) fresh.header = { ...fresh.header, title: input.topic };
      saveDraft(fresh); setDraftTick(t => t + 1);
      if (activeId.current === id) setPlan(fresh);
    } catch (e) {
      console.error(e); setFailed(f => new Set(f).add(id));
      if (activeId.current !== id) toast.error('Не удалось сгенерировать план одного из уроков');
    } finally { setGenerating(g => { const n = new Set(g); n.delete(id); return n; }); }
  }
  function create(r: CreateLessonRequest) {
    setDialog(undefined);
    if (r.lesson) {
      const l = r.lesson; const id = planIdOf(l);
      commitStore(s => upsertLesson(s, { id, subject: r.subject, grade: r.grade, title: lessonDisplayTitle(l), lessonNumber: l.lessonNumber, createdAt: Date.now() }));
      const type = r.lessonType && lessonTypeLabel(r.lessonType) !== lessonTypeLabel(l.lessonType) ? r.lessonType : undefined;
      const info: LessonInfo = { title: lessonDisplayTitle(l), subject: r.subject, grade: r.grade, lessonType: type ?? l.lessonType, durationMinutes: r.durationMinutes, goal: l.goal };
      const existing = loadDraft(id);
      show(id, info, false);
      const oldPrompt = (existing?.generationInput as { promptVersion?: string } | undefined)?.promptVersion === 'old';
      if (existing && !oldPrompt && existing.header.durationMinutes === r.durationMinutes && !r.notes && !r.attachmentText && lessonTypeLabel(existing.header.lessonType) === lessonTypeLabel(info.lessonType) && (existing.generationInput?.model ?? DEFAULT_GENERATION_MODEL) === r.model) return;
      // A plan the teacher already has becomes the base for adapting it to the changed parameters.
      void generate(id, { subject: r.subject, grade: r.grade, lessonNumber: l.lessonNumber, model: r.model, ...(type ? { lessonType: type } : {}), ...(existing ? { basePlan: editorToPlanJson(existing) } : {}), ...(r.attachmentText ? { attachmentText: r.attachmentText } : {}), ...(r.notes ? { notes: r.notes } : {}), durationMinutes: r.durationMinutes });
      return;
    }
    const id = `free-${Date.now()}`;
    const after = r.afterLessonNumber ? findLesson(r.subject, r.grade, r.afterLessonNumber) : undefined;
    const type = freeTypeInput(r.lessonType);
    const notes = [type.notes, after && `Урок стоит в тематическом плане после урока ${after.lessonNumber} «${lessonDisplayTitle(after)}» (раздел «${after.unitTopic}»).`, r.notes].filter(Boolean).join(' ');
    commitStore(s => upsertLesson(s, { id, subject: r.subject, grade: r.grade, title: r.topic, afterLessonNumber: r.afterLessonNumber, createdAt: Date.now() }));
    show(id, { title: r.topic, subject: r.subject, grade: r.grade, lessonType: r.lessonType, durationMinutes: r.durationMinutes }, !after);
    void generate(id, { subject: r.subject, grade: r.grade, topic: r.topic, model: r.model, ...(r.attachmentText ? { attachmentText: r.attachmentText } : {}), ...(type.lessonType ? { lessonType: type.lessonType } : {}), ...(notes ? { notes } : {}), durationMinutes: r.durationMinutes });
  }
  function pickReference(l: Lesson) {
    const id = planIdOf(l);
    if (hasDraft(id) || generating.has(id) || failed.has(id)) { const d = loadDraft(id); show(id, d ? infoOf(d) : { title: lessonDisplayTitle(l), subject: l.subject, grade: l.grade, lessonType: l.lessonType, durationMinutes: DEFAULT_DURATION, goal: l.goal }, false); return; }
    setDialog({ subject: l.subject, grade: l.grade, lesson: l });
  }
  function pickMine(m: MyLesson) {
    const d = loadDraft(m.id);
    const free = !m.lessonNumber && !m.afterLessonNumber;
    show(m.id, d ? infoOf(d) : { title: m.title, subject: m.subject, grade: m.grade, lessonType: undefined, durationMinutes: DEFAULT_DURATION }, free);
    if (!d && !generating.has(m.id) && !requests.current.has(m.id)) setFailed(f => new Set(f).add(m.id));
  }
  function retry() {
    if (!active) return;
    const input = requests.current.get(active.id) ?? planRef.current?.generationInput ?? (active.free || !findLesson(active.info.subject, active.info.grade, Number(active.id.split('-').at(-1)))
      ? { subject: active.info.subject, grade: active.info.grade, topic: active.info.title, durationMinutes: active.info.durationMinutes }
      : { subject: active.info.subject, grade: active.info.grade, lessonNumber: Number(active.id.split('-').at(-1)), durationMinutes: active.info.durationMinutes });
    void generate(active.id, latestInput(input as GenerationInput));
  }
  const update = (fn: (p: EditorPlan) => EditorPlan) => { if (!planRef.current) return; const next = fn(planRef.current); setPlan(next); autosave.schedule(next); };
  function current(): EditorPlan {
    document.querySelectorAll('[data-rich]').forEach(el => el.dispatchEvent(new Event('flush-plan-field')));
    const latest = planRef.current; if (!latest) throw new Error('План не открыт');
    return structuredClone(latest);
  }
  async function onDownload(kind: DownloadKind) {
    const p = current(); const n = p.lessonNumber || 'svoy';
    if (kind === 'word') {
      const errors = validateDraft(p);
      if (errors.length) { toast.error(`Перед скачиванием исправьте: ${errors.join('; ')}`); return; }
      const { planDocxBlob } = await import('@/lib/plan-docx');
      download(`plan-uroka-${n}.docx`, await planDocxBlob(p, { free: active?.free ?? Boolean(p.freeInput) }));
    } else if (kind === 'card') { const card = editorToCardPlan(p); if (card) download(`tekhkarta-${n}.doc`, await techCardWordFile(card)); }
    else if (kind === 'markdown') download(`urok-${n}.md`, editorToMarkdown(p), 'text/markdown;charset=utf-8');
    else download(`urok-${n}.json`, JSON.stringify(editorToPlanJson(p), null, 2), 'application/json;charset=utf-8');
  }
  function doDelete() {
    if (!active) return;
    deleteDraft(active.id); commitStore(s => removeLesson(s, active.id)); clearReview(active.id);
    activeId.current = undefined; setActive(undefined); setPlan(undefined); setConfirmDelete(false);
    toast.success('Урок удалён');
  }
  async function regenerateStages(request?: string) {
    const p = planRef.current; if (!p || regenerating) return false;
    setRegenerating(true);
    try {
      const previousInput = requests.current.get(p.id) ?? p.generationInput;
      const input = latestInput((p.freeInput
        ? { ...p.freeInput, durationMinutes: p.header.durationMinutes }
        : previousInput && 'lessonNumber' in previousInput
          ? { ...previousInput, durationMinutes: p.header.durationMinutes }
          : { subject: p.header.subject, grade: p.header.grade, lessonNumber: p.lessonNumber, durationMinutes: p.header.durationMinutes }) as GenerationInput);
      // Only «Ход урока» is regenerated from the teacher's current plan.
      const result = await ask(p.id, { ...input, basePlan: editorToPlanJson(current()), regenerate: request ? { request } : {} });
      const fresh = planToEditor(result);
      setPreviousStages(planRef.current?.stages); clearReview(p.id);
      update(x => ({ ...x, stages: fresh.stages, generationInput: input, ...(x.freeInput && 'topic' in input ? { freeInput: input } : {}), source: x.source ? { ...x.source, lessonStages: result.lessonStages, lesson: { ...x.source.lesson, durationMinutes: result.lesson.durationMinutes } } : result }));
      toast.success('Ход урока обновлён. Остальные блоки не изменились.');
      return true;
    } catch (e) { console.error(e); toast.error('Не удалось перегенерировать ход урока. Текущая версия сохранена — можно продолжать работу.'); return false; }
    finally { setRegenerating(false); }
  }
  /** One turn with the assistant: the whole current plan goes in; an edited plan comes back whole and only its changed fields are replaced. */
  async function askAssistant(text: string): Promise<boolean> {
    const p = planRef.current; if (!p || assistantBusy) return false;
    const id = p.id; const quotes = fragments;
    const sent = editorToAssistantPlan(current());
    const earlier = chats[id] ?? [];
    const entry: ChatEntry = { role: 'user', content: text, ...(quotes.length ? { quotes: quotes.map(f => f.text) } : {}) };
    setChats(c => ({ ...c, [id]: [...earlier, entry] })); setFragments([]); setAssistantBusy(id);
    try {
      const notes = p.generationInput?.notes ?? p.freeInput?.notes;
      const selection = buildSelection(quotes);
      const history = earlier.slice(-(ASSISTANT_HISTORY_LIMIT - ASSISTANT_HISTORY_LIMIT % 2)).map(m => ({ role: m.role, content: (m.quotes?.length ? `Выделенные фрагменты плана:\n${m.quotes.map(q => `«${q}»`).join('\n')}\n\n${m.content}` : m.content).slice(0, 20000) }));
      const result = await requestAssistant({ plan: sent, message: text, ...(history.length ? { history } : {}), ...(notes ? { notes } : {}), ...(selection ? { selection } : {}) }, trace => saveTrace(id, trace));
      setChats(c => ({ ...c, [id]: [...(c[id] ?? []), { role: 'assistant', content: result.answer }] }));
      if (result.plan) {
        const proposed = result.plan;
        if (activeId.current === id && planRef.current) {
          const applied = applyAssistantPlan(planRef.current, sent, proposed);
          update(() => applied.plan);
          setReviews(all => ({ ...all, [id]: { before: sent, proposed, changes: applied.changes } }));
        } else {
          const draft = loadDraft(id);
          if (draft) {
            const applied = applyAssistantPlan(draft, sent, proposed);
            saveDraft(applied.plan);
            setReviews(all => ({ ...all, [id]: { before: sent, proposed, changes: applied.changes } }));
          }
        }
      }
      return true;
    } catch (e) {
      console.error(e);
      // A failed turn leaves no trace in the dialogue; the request returns to the field for another try.
      setChats(c => ({ ...c, [id]: (c[id] ?? []).filter(m => m !== entry) }));
      if (activeId.current === id) setFragments(quotes);
      toast.error('Помощник не смог ответить. Запрос остался в поле — попробуйте ещё раз.');
      return false;
    } finally { setAssistantBusy(undefined); }
  }
  function acceptAssistant() { if (active) clearReview(active.id); }
  function rateAssistant(rating: AssistantRating) {
    if (!active) return;
    const id = active.id;
    setReviews(all => all[id] ? { ...all, [id]: { ...all[id], rating } } : all);
  }
  function cancelAssistant() {
    if (!active || !planRef.current) return;
    const review = reviews[active.id]; if (!review) return;
    // Reverse only the assistant's last edit; unrelated text typed by the teacher stays intact.
    const restored = applyAssistantPlan(current(), review.proposed, review.before).plan;
    update(() => restored); clearReview(active.id);
    toast.success('Изменения помощника отменены');
  }
  async function adapt() {
    const p = planRef.current; if (!p || adapting) return;
    setAdapting(true);
    try {
      const model = p.generationInput?.model ?? p.freeInput?.model ?? DEFAULT_GENERATION_MODEL;
      const previous = p.generationInput;
      if (!p.freeInput && findLesson(p.header.subject, p.header.grade, p.lessonNumber)) {
        // A reference lesson stays tied to its row: the current plan is adapted to the chosen type.
        const key = lessonTypeKey(lessonTypeLabel(p.header.lessonType)) ?? p.header.lessonType;
        const notes = previous && 'lessonNumber' in previous ? previous.notes : undefined;
        const input: GenerationInput = { subject: p.header.subject, grade: p.header.grade, lessonNumber: p.lessonNumber, model, lessonType: key, ...(notes ? { notes } : {}), durationMinutes: p.header.durationMinutes };
        const fresh = planToEditor(await ask(p.id, { ...input, basePlan: editorToPlanJson(current()) }));
        update(x => ({ ...fresh, id: x.id, generationInput: input, header: { ...fresh.header, title: x.header.title } }));
        clearReview(p.id); setEditorKey(k => k + 1);
        toast.success('Урок адаптирован под новый тип');
        return;
      }
      const type = freeTypeInput(p.header.lessonType);
      const goal = plainText(p.header.goal);
      const input = { subject: p.header.subject, grade: p.header.grade, topic: plainText(p.header.title), model, ...type, ...(goal ? { goal } : {}), durationMinutes: p.header.durationMinutes };
      const fresh = planToEditor(await ask(p.id, input));
      update(x => ({ ...fresh, id: x.id, generationInput: input, lessonNumber: x.lessonNumber, freeInput: input, header: { ...fresh.header, title: x.header.title, subject: x.header.subject, grade: x.header.grade, lessonType: x.header.lessonType, durationMinutes: x.header.durationMinutes } }));
      clearReview(p.id); setEditorKey(k => k + 1);
      toast.success('Урок адаптирован под новый тип');
    } catch (e) { console.error(e); toast.error('Не удалось адаптировать урок. Текущая версия сохранена.'); }
    finally { setAdapting(false); }
  }

  const status: 'loading' | 'error' | 'ready' = active && generating.has(active.id) ? 'loading' : plan ? 'ready' : 'error';
  const assistantShown = assistantOpen && status === 'ready' && Boolean(active);
  const review = active ? reviews[active.id] : undefined;
  const toggleAssistant = () => setAssistantOpen(o => !o);
  const deleteDialog = <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Удалить урок?</AlertDialogTitle><AlertDialogDescription>План урока и все правки будут удалены без возможности восстановления.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Отменить</AlertDialogCancel><AlertDialogAction onClick={doDelete} className="bg-[#fa3448] hover:bg-[#fa3448]/90">Удалить</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>;

  const nav: Array<[string, boolean]> = [['Уроки', true], ['Материалы', false], ['Анализ результатов', true], ['Аналитика', true], ['Обучение и вебинары', false], ['Тестовые сервисы', false], ['Администрирование', false]];
  return <div className="ds-page"><Toaster position="top-center" /><FormatToolbar onAskAssistant={status === 'ready' ? selected => { setFragments(f => [...f, ...selected].slice(0, 20)); setAssistantOpen(true); } : undefined} />
    <header className="ds-header">
      <img src={logo.url} alt="Ассистент преподавателя" width={144} height={46} className="h-[46px] w-auto shrink-0 -mt-[3px]" />
      <nav className="ds-header-menu" aria-label="Разделы">
        <button type="button" className="ds-nav-item" disabled={status !== 'ready'} title={status === 'ready' ? undefined : 'Откройте готовый урок'} aria-pressed={assistantShown} onClick={toggleAssistant}><img src={aiOrb.url} alt="" width={20} height={20} />ИИ-помощник</button>
        {nav.map(([n, more]) => <span key={n} className="ds-nav-item" title={n === 'Уроки' ? undefined : 'Скоро'} aria-disabled={n === 'Уроки' ? undefined : 'true'} aria-current={n === 'Уроки' ? 'page' : undefined}>{n}{more && <ChevronDown size={16} aria-hidden />}</span>)}
      </nav>
      <div className="flex items-center gap-2">
        {/* Below the width where the header menu fits, the same entry stays as its orb. */}
        <button type="button" className="ds-nav-item min-[1440px]:hidden" aria-label="ИИ-помощник" disabled={status !== 'ready'} title={status === 'ready' ? 'ИИ-помощник' : 'Откройте готовый урок'} aria-pressed={assistantShown} onClick={toggleAssistant}><img src={aiOrb.url} alt="" width={24} height={24} /></button>
        <span className="ds-nav-item text-ds-brand" title="Скоро" aria-disabled="true"><InfinityIcon size={20} aria-hidden /></span>
        <span className="flex h-10 w-10 items-center justify-center rounded-[8px] bg-white" title="Скоро" aria-disabled="true"><Bell size={20} aria-hidden /></span>
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild><button type="button" aria-label="Профиль" className="h-10 w-10 shrink-0 overflow-hidden rounded-[8.57px]"><img src={avatar.url} alt="" width={40} height={40} className="h-10 w-10 object-cover" /></button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="ds-menu border-0 p-2">
            <DropdownMenuItem className="ds-menu-item" onSelect={() => setTraceOpen(true)}><Braces size={20} aria-hidden />Обмен с моделью (JSON)</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
    <div className="ds-layout" data-assistant={assistantShown ? '' : undefined}>
      <LessonSidebar store={store} subject={cur.subject} grade={cur.grade} onGrade={g => { const subs = store.lessons.filter(l => l.grade === g).map(l => l.subject); setCur({ grade: g, subject: subs.includes(cur.subject ?? '') ? cur.subject : subs[0] }); }} onSubject={s => setCur(c => ({ ...c, subject: s }))}
        selectedId={active?.id} isPrepared={isPrepared} planIdOf={planIdOf} onPickReference={pickReference} onPickMine={pickMine} onCreate={() => setDialog({ subject: cur.subject, grade: cur.grade })} />
      <div className="ds-preview">
        {active ? <LessonView key={`${active.id}-${editorKey}`} info={active.info} plan={plan} status={status} free={active.free} update={update} onRetry={retry} onDownload={k => void onDownload(k)} onDelete={() => setConfirmDelete(true)}
          onRegenerate={regenerateStages} regenerating={regenerating} canUndoRegenerate={Boolean(previousStages)} onUndoRegenerate={() => { const prev = previousStages; if (prev) { update(p => ({ ...p, stages: prev })); setPreviousStages(undefined); } }}
          onAdapt={() => void adapt()} adapting={adapting} changes={review?.changes} />
          : <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 text-center"><h1 className="ds-h3">Выберите урок</h1><p className="text-base leading-6 text-ds-secondary">Откройте урок в списке «Мои уроки» или создайте новый</p><button type="button" className="ds-btn ds-btn-brand min-w-[220px]" onClick={() => setDialog({ subject: cur.subject, grade: cur.grade })}>Создать урок</button></div>}
      </div>
      {assistantShown && active && <AssistantPanel key={active.id} messages={chats[active.id] ?? []} busy={assistantBusy === active.id} fragments={fragments} onSend={askAssistant} onRemoveFragment={i => setFragments(f => f.filter((_, k) => k !== i))} onClose={() => setAssistantOpen(false)} />}
      {assistantShown && review && <AssistantReviewBar rating={review.rating} onRate={rateAssistant} onCancel={cancelAssistant} onAccept={acceptAssistant} />}
    </div>
    {dialog && <CreateLessonDialog initial={dialog} onCancel={() => setDialog(undefined)} onCreate={create} />}
    {deleteDialog}
    <ModelTraceSheet open={traceOpen} onOpenChange={setTraceOpen} lessonId={active?.id} lessonTitle={active ? plainText(plan?.header.title ?? active.info.title) : undefined} />
  </div>;
}
