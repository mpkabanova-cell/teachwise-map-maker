import {
  AlignmentType, BorderStyle, Document, ExternalHyperlink, LevelFormat, Math as OMath, MathFraction, MathRadical, MathRun, MathSubScript, MathSuperScript,
  Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType, type MathComponent, type ParagraphChild,
} from 'docx';
import { parseLatex, type MathNode } from './latex-omml';
import type { EditorPlan } from './plan-model';

const FONT = 'Arial';
const CONTENT = 9638; // A4 width minus 2 cm margins, DXA
const NONE = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const THIN = { style: BorderStyle.SINGLE, size: 4, color: '999999' };

function toMath(nodes: MathNode[]): MathComponent[] {
  return nodes.map((n): MathComponent => {
    switch (n.t) {
      case 'run': return new MathRun(n.v);
      case 'frac': return new MathFraction({ numerator: toMath(n.n), denominator: toMath(n.d) });
      case 'sup': return new MathSuperScript({ children: toMath(n.base), superScript: toMath(n.sup) });
      case 'sub': return new MathSubScript({ children: toMath(n.base), subScript: toMath(n.sub) });
      case 'sqrt': return new MathRadical({ children: toMath(n.body), ...(n.degree ? { degree: toMath(n.degree) } : {}) });
    }
  });
}

type Fmt = { bold?: boolean; italics?: boolean; underline?: object; strike?: boolean };
type Block = { children: ParagraphChild[]; list?: { ordered: boolean; level: number; ref: string }; table?: HTMLElement };
type Flow = Paragraph | Table;

/** Restricted HTML → Word paragraphs with runs, lists, links and OMML formulas. */
function richToParagraphs(html: string, base: { size?: number; bold?: boolean } = {}, opts: { keepNext?: boolean; alignment?: (typeof AlignmentType)[keyof typeof AlignmentType]; nextList?: () => string } = {}): Flow[] {
  if (!html?.trim()) return [];
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const blocks: Block[] = [];
  let current: Block | null = null;
  let listCounter = 0;
  const ensure = (): Block => { if (current) return current; current = { children: [] }; blocks.push(current); return current; };
  const inline = (node: Node, fmt: Fmt, sink: ParagraphChild[]) => {
    if (node.nodeType === 3) { const t = (node.textContent ?? '').replace(/\s+/g, ' ').replace(/\u00a0/g, ' '); if (t) sink.push(new TextRun({ text: t, font: FONT, size: base.size ?? 22, bold: !!(base.bold || fmt.bold), italics: !!fmt.italics, strike: !!fmt.strike, ...(fmt.underline ? { underline: {} } : {}) })); return; }
    if (!(node instanceof HTMLElement)) return;
    if (node.dataset['tex'] !== undefined) { sink.push(new OMath({ children: toMath(parseLatex(node.dataset['tex'])) })); return; }
    const tag = node.tagName.toLowerCase();
    const next: Fmt = { ...fmt, ...(tag === 'strong' || tag === 'b' ? { bold: true } : {}), ...(tag === 'em' || tag === 'i' ? { italics: true } : {}), ...(tag === 'u' ? { underline: {} } : {}), ...(tag === 's' ? { strike: true } : {}) };
    if (tag === 'br') { sink.push(new TextRun({ break: 1 })); return; }
    if (tag === 'a') {
      const runs: ParagraphChild[] = []; node.childNodes.forEach(c => inline(c, { ...next, underline: {} }, runs));
      sink.push(new ExternalHyperlink({ link: node.getAttribute('href') ?? '', children: runs as TextRun[] })); return;
    }
    node.childNodes.forEach(c => inline(c, next, sink));
  };
  const block = (node: Node, level: number, list?: { ordered: boolean; ref: string }) => {
    if (node instanceof HTMLElement) {
      const tag = node.tagName.toLowerCase();
      if (tag === 'table') { current = null; blocks.push({ children: [], table: node }); return; }
      if (tag === 'p' || tag === 'div') { current = null; const b = ensure(); node.childNodes.forEach(c => inline(c, {}, b.children)); current = null; return; }
      if (tag === 'ul' || tag === 'ol') { current = null; const ref = tag === 'ol' ? (opts.nextList?.() ?? `num-${listCounter++}`) : 'bullets'; node.childNodes.forEach(c => block(c, list ? level + 1 : 0, { ordered: tag === 'ol', ref })); current = null; return; }
      if (tag === 'li') {
        current = null; const b: Block = { children: [], ...(list ? { list: { ...list, level } } : {}) }; blocks.push(b);
        node.childNodes.forEach(c => { if (c instanceof HTMLElement && /^(ul|ol)$/i.test(c.tagName)) { block(c, level, list); } else if (c instanceof HTMLElement && c.tagName === 'P') c.childNodes.forEach(cc => inline(cc, {}, b.children)); else inline(c, {}, b.children); });
        current = null; return;
      }
    }
    inline(node, {}, ensure().children);
  };
  doc.body.firstChild?.childNodes.forEach(n => block(n, 0));
  // A Markdown table becomes an editable Word table; header cells are bold.
  const wordTable = (el: HTMLElement) => {
    const trs = [...el.querySelectorAll('tr')];
    const columns = Math.max(1, ...trs.map(tr => tr.children.length));
    return new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: trs.map(tr => new TableRow({ children: Array.from({ length: columns }, (_, k) => {
      const source = tr.children[k]; const runs: ParagraphChild[] = [];
      source?.childNodes.forEach(c => inline(c, source.tagName === 'TH' ? { bold: true } : {}, runs));
      return new TableCell({ borders: { top: THIN, bottom: THIN, left: THIN, right: THIN }, margins: { top: 60, bottom: 60, left: 100, right: 100 }, children: [new Paragraph({ children: runs })] });
    }) })) });
  };
  return blocks.filter(b => b.table || b.children.length).map(b => b.table ? wordTable(b.table) : new Paragraph({
    children: b.children, spacing: { after: 60, line: 276 }, keepLines: false, widowControl: true, keepNext: !!opts.keepNext, ...(opts.alignment ? { alignment: opts.alignment } : {}),
    ...(b.list ? { numbering: { reference: b.list.ref, level: Math.min(b.list.level, 2) } } : {}),
  }));
}

const text = (t: string, o: { bold?: boolean; size?: number; color?: string } = {}) => new TextRun({ text: t, font: FONT, size: o.size ?? 22, bold: !!o.bold, ...(o.color ? { color: o.color } : {}) });
const heading = (t: string, size = 28) => new Paragraph({ children: [text(t, { bold: true, size })], spacing: { before: 280, after: 120 }, keepNext: true, keepLines: true });
/** Word needs a paragraph after a table that ends a cell. */
const withTail = (items: Flow[]): Flow[] => items.at(-1) instanceof Table ? [...items, new Paragraph('')] : items;
const plainText = (html: string) => html.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');

export function buildPlanDocument(p: EditorPlan) {
  const L = p.labels;
  let listCounter = 0;
  const rich = (html: string, base: Parameters<typeof richToParagraphs>[1] = {}, opts: Parameters<typeof richToParagraphs>[2] = {}) => richToParagraphs(html, base, { ...opts, nextList: () => `num-${listCounter++}` });
  const cardCell = (m: EditorPlan['materials'][number] | null) => new TableCell({
    width: { size: CONTENT / 3, type: WidthType.DXA }, margins: { top: 120, bottom: 120, left: 140, right: 140 },
    borders: m ? { top: THIN, bottom: THIN, left: THIN, right: THIN } : { top: NONE, bottom: NONE, left: NONE, right: NONE },
    children: m ? [new Paragraph({ children: [text(m.title, { bold: true })] }), new Paragraph({ children: [text(m.note, { size: 20, color: '555555' })] })] : [new Paragraph({ children: [text('+ Создать ещё', { bold: true })] })],
  });
  const rows: TableRow[] = [];
  for (let i = 0; i < p.materials.length; i += 3) {
    const slice = p.materials.slice(i, i + 3);
    rows.push(new TableRow({ cantSplit: true, children: [0, 1, 2].map(k => cardCell(slice[k] ?? null)) }));
  }
  // Only the stage lead is indivisible; subsequent paragraphs can flow to the next page.
  const stageRows = p.stages.flatMap((s, i) => {
    const scenario = rich(s.scenario);
    const lead = scenario.shift() ?? new Paragraph('');
    const cell = (content: Flow[], time = '') => { const children = withTail(content); return new TableRow({ children: [
      new TableCell({ width: { size: 1000, type: WidthType.DXA }, borders: { top: NONE, bottom: NONE, left: NONE, right: THIN }, margins: { top: 0, bottom: 0, left: 0, right: 100 }, children: [new Paragraph({ children: [text(time, { bold: true })] })] }),
      new TableCell({ width: { size: CONTENT - 1000, type: WidthType.DXA }, borders: { top: NONE, bottom: NONE, left: NONE, right: NONE }, margins: { top: 0, bottom: 60, left: 160, right: 0 }, children }),
    ] }); };
    const goal = rich(`<p><strong>Цель этапа. </strong>${s.goal.replace(/<\/?p>/g, ' ').trim() || '—'}</p>`, {}, { keepNext: true });
    return [
      new TableRow({ cantSplit: true, children: [
        new TableCell({ width: { size: 1000, type: WidthType.DXA }, borders: { top: NONE, bottom: NONE, left: NONE, right: THIN }, margins: { top: 120, bottom: 0, left: 0, right: 100 }, children: [new Paragraph({ children: [text(`${s.minutes} мин`, { bold: true })] })] }),
        new TableCell({ width: { size: CONTENT - 1000, type: WidthType.DXA }, borders: { top: NONE, bottom: NONE, left: NONE, right: NONE }, margins: { top: 120, bottom: 60, left: 160, right: 0 }, children: [
          new Paragraph({ children: [text(`Этап ${i + 1}. ${s.title}`, { bold: true })], keepNext: true, keepLines: true, spacing: { after: 60 } }), ...goal, ...withTail([lead]),
        ] }),
      ] }),
      ...scenario.map(paragraph => cell([paragraph])),
      ...([['Действия учеников', s.students], ['Результат этапа', s.result], ['Материалы', s.materials]] as const).filter(([label, value]) => label !== 'Материалы' || Boolean(plainText(value ?? '').replace('—', '').trim())).flatMap(([label, value]) => [cell([new Paragraph({ children: [text(`${label}:`, { bold: true })], keepNext: true })]), ...rich(value || '<p>—</p>').map(paragraph => cell([paragraph]))]),
      ...(i === p.stages.length - 1 && plainText(p.homework).trim() ? [cell([new Paragraph({ children: [text(`${L.homework}:`, { bold: true })], keepNext: true, spacing: { before: 120 } })]), ...rich(p.homework).map(paragraph => cell([paragraph]))] : []),
    ];
  });
  const children = [
        new Paragraph({ alignment: AlignmentType.CENTER, children: [text(plainText(p.header.title), { bold: true, size: 32 })], spacing: { after: 120 } }),
        new Paragraph({ alignment: AlignmentType.CENTER, children: [text(`${p.header.subject} · ${p.header.grade} · ${p.header.lessonType} · ${p.header.durationMinutes} минут`, { color: '555555' })], spacing: { after: 120 } }),
        ...rich(`<p><strong>Цель урока — </strong>${p.header.goal.replace(/<\/?p>/g, ' ').trim()}</p>`, {}, { alignment: AlignmentType.CENTER }),
        heading(L.materials),
        new Table({ width: { size: CONTENT, type: WidthType.DXA }, columnWidths: [CONTENT / 3, CONTENT / 3, CONTENT / 3], rows }),
        heading(L.tasksAndResults),
        heading(L.concepts, 24), ...rich(p.concepts),
        ...(plainText(p.newConcepts).trim() ? [heading(L.newConcepts, 24), ...rich(p.newConcepts)] : []),
        heading(L.results, 24),
        ...p.results.flatMap(r => [...(p.results.length > 1 ? [new Paragraph({ children: [text(r.label, { bold: true, color: '555555' })], keepNext: true, spacing: { before: 120 } })] : []), ...rich(r.content)]),
        heading(L.objectives, 24), ...rich(p.objectives),
        heading(`${L.stages} · ${p.stages.reduce((a, s) => a + s.minutes, 0)} минут`),
        new Table({ width: { size: CONTENT, type: WidthType.DXA }, columnWidths: [1000, CONTENT - 1000], rows: stageRows, borders: { top: NONE, bottom: NONE, left: NONE, right: NONE, insideHorizontal: NONE, insideVertical: NONE } }),
        ...(p.content ? [heading(L.content), ...rich(p.content)] : []),
      ];
  const doc = new Document({
    creator: 'Урок по плану', title: plainText(p.header.title),
    styles: { default: { document: { run: { font: FONT, size: 22 } } } },
    numbering: { config: [
      { reference: 'bullets', levels: [0, 1, 2].map(level => ({ level, format: LevelFormat.BULLET, text: (['•', '◦', '▪'][level] ?? '•'), alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540 + level * 360, hanging: 270 } } } })) },
      ...Array.from({ length: Math.max(1, listCounter) }, (_, k) => ({ reference: `num-${k}`, levels: [0, 1, 2].map(level => ({ level, format: LevelFormat.DECIMAL, start: 1, text: `%${level + 1}.`, alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540 + level * 360, hanging: 360 } } } })) })),
    ] },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } },
      children,
    }],
  });
  return doc;
}

export async function planDocxBlob(p: EditorPlan): Promise<Blob> {
  return Packer.toBlob(buildPlanDocument(p));
}
