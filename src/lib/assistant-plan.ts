import type { AssistantPlan, AssistantSelection, AssistantStage } from './assistant-contract';
import { editorToPlanJson, listHtml, mdToRich, type EditorPlan, type EditorStage } from './plan-model';

/** A fragment the teacher selected: the plan field it sits in and the selected text. */
export type PlanFragment = { field: string; text: string };
/** Plan fields the assistant changed: field key → the field's content before the change (empty for a new stage). */
export type PlanChanges = Record<string, string>;
export const stageField = (id: string, name: keyof AssistantStage) => `stages.${id}.${name}`;

/** The teacher's current plan as the assistant receives it. Needs a DOM. */
export function editorToAssistantPlan(p: EditorPlan): AssistantPlan {
  const json = editorToPlanJson(p);
  return { ...json, stages: json.stages.map((stage, i) => ({ id: p.stages[i]?.id ?? `stage-${i + 1}`, ...stage })) };
}

const LIST_FIELDS = ['keyConcepts', 'newConcepts', 'educationalResults', 'objectives'] as const;
/** `selection` of the spec: the plan's own field names and nesting, stage ids kept, only the selected text. */
export function buildSelection(fragments: PlanFragment[]): AssistantSelection | undefined {
  const selection: AssistantSelection = {};
  for (const { field, text } of fragments) {
    const value = text.trim().slice(0, 8000);
    if (!value) continue;
    const stage = /^stages\.(.+)\.(title|goal|teacherActivity|studentActivity|result|materials)$/.exec(field);
    if (stage) {
      const [, id = '', name = ''] = stage;
      const list = selection.stages ??= [];
      let item = list.find(s => s.id === id);
      if (!item) { item = { id }; list.push(item); }
      if (name === 'materials') (item.materials ??= []).push(value);
      else { const key = name as 'title' | 'goal' | 'teacherActivity' | 'studentActivity' | 'result'; item[key] = item[key] ? `${item[key]}\n${value}` : value; }
    } else if (field === 'title' || field === 'goal') selection[field] = selection[field] ? `${selection[field]}\n${value}` : value;
    else if ((LIST_FIELDS as readonly string[]).includes(field)) (selection[field as typeof LIST_FIELDS[number]] ??= []).push(value);
  }
  return Object.keys(selection).length ? selection : undefined;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** The assistant may mark a single formula with $…$; the editor reads \( … \). */
const rich = (md: string) => mdToRich(md.replace(/(?<![\\$])\$(?!\$)([^$\n]+?)(?<![\\$])\$(?!\$)/g, '\\($1\\)'));

/**
 * Puts the assistant's full plan into the teacher's plan. Only fields that differ from the plan sent to the assistant are rewritten,
 * so everything else — and anything the teacher typed meanwhile in untouched fields — stays exactly as it is.
 */
export function applyAssistantPlan(p: EditorPlan, sent: AssistantPlan, next: AssistantPlan): { plan: EditorPlan; changes: PlanChanges; removed: string[] } {
  const changes: PlanChanges = {};
  const plan: EditorPlan = { ...p, header: { ...p.header } };
  if (next.goal !== sent.goal) { changes['goal'] = p.header.goal; plan.header.goal = rich(next.goal); }
  if (!same(next.objectives, sent.objectives)) { changes['objectives'] = p.objectives; plan.objectives = listHtml(next.objectives); }
  if (!same(next.keyConcepts, sent.keyConcepts)) { changes['keyConcepts'] = p.concepts; plan.concepts = listHtml(next.keyConcepts); }
  if (!same(next.newConcepts, sent.newConcepts)) { changes['newConcepts'] = p.newConcepts; plan.newConcepts = listHtml(next.newConcepts); }
  if (!same(next.educationalResults, sent.educationalResults)) {
    changes['educationalResults'] = p.results.map(r => r.content).join('');
    plan.results = [{ id: 'results-предметные', label: 'Предметные', content: listHtml(next.educationalResults) }];
  }
  // Older lessons keep homework in a field of its own that travels inside the last stage's teacher activity.
  const lastId = p.stages.at(-1)?.id;
  const homeworkMoves = Boolean(p.homework) && !(next.stages.at(-1)?.id === lastId && next.stages.at(-1)?.teacherActivity === sent.stages.at(-1)?.teacherActivity);
  plan.stages = next.stages.map(stage => {
    const before = p.stages.find(s => s.id === stage.id);
    const was = sent.stages.find(s => s.id === stage.id);
    const mark = (name: keyof AssistantStage, previous: string) => { changes[stageField(stage.id, name)] = previous; };
    if (!before || !was) {
      for (const name of ['title', 'durationMinutes', 'goal', 'teacherActivity', 'studentActivity', 'result', 'materials'] as const) mark(name, '');
      return { id: stage.id, title: stage.title.trim(), minutes: stage.durationMinutes, goal: rich(stage.goal), scenario: rich(stage.teacherActivity), students: rich(stage.studentActivity), result: rich(stage.result), materials: listHtml(stage.materials) };
    }
    const updated: EditorStage = { ...before };
    if (stage.title !== was.title) { mark('title', before.title); updated.title = stage.title.trim(); }
    if (stage.durationMinutes !== was.durationMinutes) { mark('durationMinutes', String(before.minutes)); updated.minutes = stage.durationMinutes; }
    if (stage.goal !== was.goal) { mark('goal', before.goal); updated.goal = rich(stage.goal); }
    if (stage.teacherActivity !== was.teacherActivity) { mark('teacherActivity', before.scenario); updated.scenario = rich(stage.teacherActivity); }
    else if (homeworkMoves && stage.id === lastId) updated.scenario = rich(stage.teacherActivity);
    if (stage.studentActivity !== was.studentActivity) { mark('studentActivity', before.students ?? ''); updated.students = rich(stage.studentActivity); }
    if (stage.result !== was.result) { mark('result', before.result ?? ''); updated.result = rich(stage.result); }
    if (!same(stage.materials, was.materials)) { mark('materials', before.materials ?? ''); updated.materials = listHtml(stage.materials); }
    return updated;
  });
  if (homeworkMoves) plan.homework = '';
  const removed = p.stages.filter(s => !next.stages.some(n => n.id === s.id)).map(s => s.title);
  return { plan, changes, removed };
}
