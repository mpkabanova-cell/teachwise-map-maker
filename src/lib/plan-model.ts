import { marked } from 'marked';
import { findLesson, lessonPlanId, lessonDisplayTitle } from './lesson-data';
import type { Plan } from './lesson-plan';
import type { GenerationInput } from './generation-api';
import type { GenerationModel } from './generation-models';
import { stageParts } from './stage-parts';
import { lessonTypeLabel } from './lesson-types';
import type { PlanJson } from './plan-contract';

/** Versioned, editable plan. Rich fields hold a restricted HTML subset; formulas are <span data-tex="..."></span>. */
export const EDITOR_VERSION = 1;
export type Rich = string;
export type EditorStage = { id: string; title: string; goal: Rich; minutes: number; scenario: Rich; students?: Rich; materials?: Rich; result?: Rich };
export type ResultGroup = { id: string; label: string; content: Rich };
export type Material = { id: string; title: string; note: string; status: 'available' | 'create'; anchor?: string };
export type EditorPlan = {
  version: typeof EDITOR_VERSION;
  id: string;
  lessonNumber: number;
  generationInput?: GenerationInput;
  header: { title: string; subject: string; grade: string; lessonType: string; durationMinutes: number; goal: Rich };
  labels: { materials: string; tasksAndResults: string; objectives: string; results: string; concepts: string; newConcepts: string; stages: string; content: string; homework: string };
  materials: Material[];
  objectives: Rich;
  results: ResultGroup[];
  concepts: Rich;
  newConcepts: Rich;
  stages: EditorStage[];
  content: Rich;
  homework: Rich;
  /** Teacher's own topic and parameters when the plan was made without a reference (free mode). */
  freeInput?: { subject: string; grade: string; topic: string; model?: GenerationModel | undefined; lessonType?: string | undefined; goal?: string | undefined; notes?: string | undefined; durationMinutes?: number | undefined };
  /** Original validated plan: kept for the technological card. */
  source?: Plan;
};

export const DEFAULT_LABELS: EditorPlan['labels'] = { materials: 'Материалы к уроку', tasksAndResults: 'Задачи и результаты', objectives: 'Задачи урока', results: 'Планируемые результаты', concepts: 'Ключевые понятия', newConcepts: 'Новые понятия', stages: 'Ход урока', content: 'Задания и ответы', homework: 'Домашнее задание' };

export const DEFAULT_MATERIALS: Material[] = [
  { id: 'presentation', title: 'Презентация', note: 'Учителю и классу · проблемная ситуация, объяснение и самопроверка', status: 'create' },
  { id: 'worksheet', title: 'Рабочий лист', note: 'Каждому ученику · самостоятельная работа и самопроверка', status: 'create' },
  { id: 'homework', title: 'Домашние задания', note: 'Ученикам — в конце урока, для работы дома', status: 'available', anchor: 'block-homework' },
  { id: 'classwork', title: 'Классная работа', note: 'Каждой паре · первичное закрепление и взаимопроверка', status: 'create' },
  { id: 'motivation', title: 'Мотивирующее задание', note: 'Классу — в начале урока, чтобы заинтересовать', status: 'create' },
];

const escapeAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const mathSpan = (tex: string) => `<span data-tex="${escapeAttr(tex.trim())}"></span>`;

/** Markdown with \( \) / \[ \] formulas → restricted HTML. */
export function mdToRich(md: string): Rich {
  if (!md?.trim()) return '';
  const formulas: string[] = [];
  const protectedMd = md.replace(/\r\n/g, '\n')
    .replace(/\\\[([\s\S]*?)\\\]|\\\(([\s\S]*?)\\\)|\$\$([\s\S]*?)\$\$/g, (_m, a?: string, b?: string, c?: string) => { formulas.push((a ?? b ?? c ?? '').replace(/\s*\n\s*/g, ' ')); return `@@F${formulas.length - 1}@@`; });
  const html = (marked.parse(protectedMd, { async: false, gfm: true, breaks: false }) as string)
    .replace(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/g, '<p><strong>$1</strong></p>')
    .replace(/<\/?(?:hr|code|pre|blockquote)[^>]*>/g, '').replace(/<(table|thead|tbody|tr|th|td)\s[^>]*>/g, '<$1>')
    .replace(/@@F(\d+)@@/g, (_m, i: string) => mathSpan(formulas[Number(i)] ?? ''))
    .replace(/\n+/g, '').trim();
  return html;
}

/** Move legacy supplementary material to its teaching stage; keep only unseen examples/tasks. */
export function distributeContent(stages: EditorStage[], content: string): EditorStage[] {
  const next = stages.map(s => ({ ...s }));
  const seen = new Set(next.flatMap(s => [...s.scenario.matchAll(/data-tex="([^"]+)"/g)].map(m => m[1]?.replace(/\s/g, ''))));
  let target = Math.max(0, next.findIndex(s => /открытие|объяснение|тренировка|применение/i.test(s.title)));
  for (const part of content.split(/(?=<p><strong>)/)) {
    const title = part.match(/^<p><strong>(.*?)<\/strong><\/p>/)?.[1] ?? '';
    const pattern = /ответ|самопровер|самостоятель|вариант/i.test(title) ? /самостоятель|контрольной|самопровер/i : /закрепление/i.test(title) ? /закрепление/i : /мотивац|проблем/i.test(title) ? /мотивац/i : null;
    if (pattern) { const index = next.findIndex(s => pattern.test(s.title)); if (index >= 0) target = index; }
    const formulas = [...part.matchAll(/data-tex="([^"]+)"/g)].map(m => m[1]?.replace(/\s/g, ''));
    if (!formulas.length || formulas.every(f => seen.has(f))) continue;
    const stage = next[target];
    if (stage) stage.scenario += part;
    formulas.forEach(f => seen.add(f));
  }
  return next;
}

const stripTitle = (text: string, title: string) => (text ?? '').replace(new RegExp(`^\\s*#{1,4}\\s*${title}\\s*\\n?`, 'i'), '').trim();
const tableRows = (text: string) => (text ?? '').split('\n').filter(l => /^\s*\|/.test(l))
  .map(l => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim()))
  .filter(r => r.length >= 2 && !r.every(c => /^:?-{2,}:?$/.test(c)));
export const listHtml = (items: string[]) => items.length ? `<ul>${items.map(i => `<li>${mdToRich(i).replace(/^<p>|<\/p>$/g, '')}</li>`).join('')}</ul>` : '';
const splitItems = (text: string) => text.split(/;(?![^\\]*\\\))/).map(s => s.trim()).filter(Boolean);

/** Converts the generated (or older stored) Markdown Plan into the editor model, keeping tasks, formulas and examples. */
export function planToEditor(plan: Plan): EditorPlan {
  const ref = findLesson(plan.lesson.subject, plan.lesson.grade, plan.lesson.number);
  const groups = new Map<string, string[]>();
  for (const row of tableRows(plan.plannedResults?.table).slice(1)) {
    const head = (row[0] ?? '').replace(/\*\*/g, '').trim();
    const label = /^Метапредмет/i.test(head) ? 'Метапредметные' : /^Личност/i.test(head) ? 'Личностные' : /^Предмет/i.test(head) ? 'Предметные' : head;
    groups.set(label, [...(groups.get(label) ?? []), ...splitItems(row.slice(1).join(' | '))]);
  }
  const order = ['Личностные', 'Метапредметные', 'Предметные'];
  const results = [...groups.entries()].sort((a, b) => (order.indexOf(a[0]) + 99) % 99 - (order.indexOf(b[0]) + 99) % 99)
    .map(([label, items]) => ({ id: `results-${order.indexOf(label) >= 0 ? order[order.indexOf(label)] : label}`.toLowerCase(), label, content: listHtml(items) }));
  const conceptRows = tableRows(plan.keyConcepts?.table).slice(1);
  const concepts = [...new Set(conceptRows.flatMap(r => splitItems(r[0] ?? '')).filter(c => c && c !== '—'))];
  const newConcepts = [...new Set(conceptRows.flatMap(r => splitItems(r[1] ?? '')).filter(c => c && c !== '—'))];
  const prereq = stripTitle(plan.prerequisites?.content, 'Опорные знания и умения');
  const stages: EditorStage[] = (plan.lessonStages ?? []).map((s, i) => {
    const p = stageParts(s.content);
    const scenarioMd = p.teacher || p.students;
    let scenario = mdToRich(scenarioMd);
    if (i === 1 && prereq) scenario += `<p><strong>Опорные знания:</strong></p>${mdToRich(prereq)}`;
    return { id: s.id || `stage-${i + 1}`, title: p.title.replace(/^\d+\.\s*/, '') || `Этап ${i + 1}`, goal: mdToRich(p.goal), minutes: s.durationMinutes, scenario, students: mdToRich(p.students), materials: mdToRich(p.materials), result: mdToRich(p.result) };
  });
  return {
    version: EDITOR_VERSION,
    id: lessonPlanId(plan.lesson.subject, plan.lesson.grade, plan.lesson.number),
    lessonNumber: plan.lesson.number,
    header: { title: ref ? lessonDisplayTitle(ref) : plan.lesson.title, subject: plan.lesson.subject, grade: plan.lesson.grade, lessonType: plan.lesson.lessonType, durationMinutes: plan.lesson.durationMinutes || 45, goal: mdToRich(stripTitle(plan.goal?.content, 'Цель урока')) },
    labels: { ...DEFAULT_LABELS },
    materials: DEFAULT_MATERIALS.map(m => ({ ...m })),
    objectives: mdToRich(stripTitle(plan.objectives?.content, 'Задачи урока')),
    results,
    concepts: listHtml(concepts),
    newConcepts: listHtml(newConcepts),
    stages: distributeContent(stages, mdToRich(stripTitle(plan.lessonContent?.content, 'Содержание урока'))),
    content: '',
    homework: mdToRich(stripTitle(plan.homework?.content, 'Домашнее задание')),
    source: plan,
  };
}

export const isEditorPlan = (v: unknown): v is EditorPlan => !!v && typeof v === 'object' && (v as EditorPlan).version === EDITOR_VERSION && Array.isArray((v as EditorPlan).stages);
export const isLegacyPlan = (v: unknown): v is Plan => !!v && typeof v === 'object' && !!(v as Plan).lesson && Array.isArray((v as Plan).lessonStages);

/** Accepts editor JSON or the older Markdown-based Plan JSON. */
export function toEditorPlan(v: unknown): EditorPlan {
  if (isEditorPlan(v)) {
    const restored = v.newConcepts === undefined && v.source ? planToEditor(v.source) : undefined;
    return { ...v, labels: { ...DEFAULT_LABELS, ...v.labels, ...(v.labels?.concepts === 'Основные понятия' ? { concepts: DEFAULT_LABELS.concepts } : {}) }, concepts: restored?.concepts ?? v.concepts, newConcepts: v.newConcepts ?? restored?.newConcepts ?? '', stages: distributeContent(v.stages.map((s, i) => {
      const source = stageParts(v.source?.lessonStages[i]?.content ?? '');
      return { ...s, students: s.students ?? mdToRich(source.students), materials: s.materials ?? mdToRich(source.materials), result: s.result ?? mdToRich(source.result) };
    }), v.content), content: '' };
  }
  if (isLegacyPlan(v)) return planToEditor(v);
  throw new Error('Неизвестный формат плана');
}

export const totalMinutes = (p: EditorPlan) => p.stages.reduce((s, st) => s + (Number(st.minutes) || 0), 0);

const plain = (html: string) => html.replace(/<span data-tex="[^"]*"><\/span>/g, 'x').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();

/** Draft checks for a teacher's edited plan — independent of the reference wording. */
export function validateDraft(p: EditorPlan): string[] {
  const errors: string[] = [];
  const total = totalMinutes(p);
  if (total !== p.header.durationMinutes) errors.push(`Сумма времени этапов ${total} мин, а должна быть ${p.header.durationMinutes} мин`);
  p.stages.forEach((s, i) => {
    if (!Number.isInteger(Number(s.minutes)) || Number(s.minutes) <= 0) errors.push(`Этап ${i + 1}: длительность должна быть целым положительным числом`);
    if (!s.title.trim()) errors.push(`Этап ${i + 1}: нет названия`);
  });
  if (!plain(p.header.title)) errors.push('Не указана тема урока');
  if (!p.stages.length) errors.push('Нет этапов урока');
  return errors;
}

/** Restricted HTML → Markdown with \( \) formulas (for the Markdown download). Needs a DOM. */
export function richToMd(html: string): string {
  if (!html) return '';
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const walk = (n: Node, listDepth = 0): string => {
    if (n.nodeType === 3) return (n.textContent ?? '').replace(/\u00a0/g, ' ');
    if (!(n instanceof HTMLElement)) return '';
    const inner = () => [...n.childNodes].map(c => walk(c, listDepth)).join('');
    const tag = n.tagName.toLowerCase();
    if (n.dataset['tex'] !== undefined) return `\\(${n.dataset['tex']}\\)`;
    if (tag === 'strong' || tag === 'b') return `**${inner()}**`;
    if (tag === 'em' || tag === 'i') return `*${inner()}*`;
    if (tag === 's' || tag === 'strike' || tag === 'del') return `~~${inner()}~~`;
    if (tag === 'u') return inner();
    if (tag === 'a') return `[${inner()}](${n.getAttribute('href') ?? ''})`;
    if (tag === 'br') return '\n';
    if (tag === 'p' || tag === 'div') return `${inner().trim()}\n\n`;
    if (tag === 'table') return [...n.querySelectorAll('tr')].map((tr, i) => { const cells = [...tr.children].map(c => [...c.childNodes].map(x => walk(x, listDepth)).join('').replace(/\s*\n+\s*/g, ' ').replace(/\|/g, '\\|').trim()); return `| ${cells.join(' | ')} |${i === 0 ? `\n|${cells.map(() => '---').join('|')}|` : ''}`; }).join('\n') + '\n\n';
    if (tag === 'ul' || tag === 'ol') return [...n.children].map((li, i) => `${'  '.repeat(listDepth)}${tag === 'ol' ? `${i + 1}.` : '-'} ${[...li.childNodes].map(c => walk(c, listDepth + 1)).join('').trim()}`).join('\n') + '\n\n';
    return inner();
  };
  return walk(doc.body.firstChild!).replace(/\n{3,}/g, '\n\n').trim();
}

export function editorToMarkdown(p: EditorPlan): string {
  const L = p.labels;
  return [
    `# ${plain(p.header.title)}`,
    `**${p.header.subject} · ${p.header.grade} · ${p.header.lessonType} · ${p.header.durationMinutes} минут**`,
    `**Цель урока:** ${richToMd(p.header.goal)}`,
    `## ${L.materials}`, p.materials.map(m => `- **${m.title}** — ${m.note}`).join('\n'),
    `## ${L.tasksAndResults}`, `### ${L.objectives}`, richToMd(p.objectives),
    `### ${L.results}`, ...p.results.map(r => p.results.length > 1 ? `**${r.label}**\n\n${richToMd(r.content)}` : richToMd(r.content)),
    `### ${L.concepts}`, richToMd(p.concepts),
    ...(plain(p.newConcepts) ? [`### ${L.newConcepts}`, richToMd(p.newConcepts)] : []),
    `## ${L.stages}`, ...p.stages.map((s, i) => `### Этап ${i + 1}. ${s.title} — ${s.minutes} мин\n\n**Цель этапа:** ${richToMd(s.goal) || '—'}\n\n**Действия учителя:**\n${richToMd(s.scenario)}\n\n**Действия учеников:**\n${richToMd(s.students ?? '') || '—'}\n\n**Результат этапа:**\n${richToMd(s.result ?? '') || '—'}${plain(s.materials ?? '') && plain(s.materials ?? '') !== '—' ? `\n\n**Материалы:**\n${richToMd(s.materials ?? '')}` : ''}${i === p.stages.length - 1 && richToMd(p.homework).trim() ? `\n\n**${L.homework}:**\n${richToMd(p.homework)}` : ''}`),
    ...(p.content ? [`## ${L.content}`, richToMd(p.content)] : []),
  ].filter(Boolean).join('\n\n');
}

/** One string per list item or paragraph of a rich field. Needs a DOM. */
function richItems(html: string): string[] {
  if (!html) return [];
  const root = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html').body.firstElementChild;
  const items = root ? [...root.querySelectorAll('li')].filter(li => !li.querySelector('li')) : [];
  const texts = items.length ? items.map(li => richToMd(li.innerHTML)) : richToMd(html).split(/\n+/);
  return texts.map(t => t.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim()).filter(t => t && t !== '—');
}

/** The plan JSON of the service contract, built from the teacher's current fields: the JSON download and the base plan for adaptation. Needs a DOM. */
export function editorToPlanJson(p: EditorPlan): PlanJson {
  const homework = richToMd(p.homework).trim();
  return {
    title: plain(p.header.title), subject: p.header.subject, grade: p.header.grade, lessonType: lessonTypeLabel(p.header.lessonType), durationMinutes: p.header.durationMinutes,
    goal: richToMd(p.header.goal),
    keyConcepts: richItems(p.concepts),
    newConcepts: richItems(p.newConcepts),
    educationalResults: p.results.flatMap(r => richItems(r.content)),
    objectives: richItems(p.objectives),
    stages: p.stages.map((s, i) => ({
      title: s.title, durationMinutes: Number(s.minutes) || 0, goal: richToMd(s.goal),
      teacherActivity: richToMd(s.scenario) + (i === p.stages.length - 1 && homework ? `\n\n**${p.labels.homework}:**\n\n${homework}` : ''),
      studentActivity: richToMd(s.students ?? ''), result: richToMd(s.result ?? ''), materials: richItems(s.materials ?? ''),
    })),
  };
}

/** Card and its download read the teacher's current editor fields, not the initial AI copy. */
export function editorToCardPlan(p: EditorPlan): Plan | undefined {
  if (!p.source) return undefined;
  return { ...p.source, lesson: { ...p.source.lesson, title: p.header.title, subject: p.header.subject, grade: p.header.grade },
    keyConcepts: { title: '## Понятия урока', table: `| Ключевые понятия | Новые понятия |\n|---|---|\n| ${richItems(p.concepts).join('; ') || '—'} | ${richItems(p.newConcepts).join('; ') || '—'} |` },
    lessonStages: p.stages.map((s, i) => ({ id: s.id, durationMinutes: s.minutes, content: `### ${i + 1}. ${s.title}\n**Цель этапа:** ${richToMd(s.goal)}\n**Деятельность учителя**\n${richToMd(s.scenario)}\n**Деятельность учащихся**\n${richToMd(s.students ?? '')}\n**Результат этапа:** ${richToMd(s.result ?? '')}\n**Материалы:**\n${richToMd(s.materials ?? '')}` })), homework: { content: richToMd(p.homework) } };
}
