import {
  AlignmentType, BorderStyle, Document, ExternalHyperlink, LevelFormat, Math as OMath, MathFraction, MathRadical, MathRun, MathSubScript, MathSuperScript,
  Packer, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType, type MathComponent, type ParagraphChild,
} from 'docx';
import { parseLatex, type MathNode } from './latex-omml';
import type { EditorPlan } from './plan-model';
import { className } from './my-lessons';
import { lessonTypeLabel } from './lesson-types';
import { MATERIAL_CHOICES, tasksTitle } from './lesson-display';

const FONT = 'Onest';
const INK = '161A33';
const SECONDARY = '656C94';
const CONTENT = 9638; // A4 width minus 2 cm margins, DXA
const NONE = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const THIN = { style: BorderStyle.SINGLE, size: 4, color: 'E4E6F7' };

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
function richToParagraphs(html: string, base: { size?: number; bold?: boolean; color?: string } = {}, opts: { keepNext?: boolean; alignment?: (typeof AlignmentType)[keyof typeof AlignmentType]; nextList?: () => string; width?: number; prefix?: string } = {}): Flow[] {
  if (!html?.trim()) return [];
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const blocks: Block[] = [];
  let current: Block | null = null;
  let listCounter = 0;
  const ensure = (): Block => { if (current) return current; current = { children: [] }; blocks.push(current); return current; };
  const inline = (node: Node, fmt: Fmt, sink: ParagraphChild[]) => {
    if (node.nodeType === 3) { const t = (node.textContent ?? '').replace(/\s+/g, ' ').replace(/\u00a0/g, ' '); if (t) sink.push(new TextRun({ text: t, font: FONT, size: base.size ?? 24, color: base.color ?? INK, bold: !!(base.bold || fmt.bold), italics: !!fmt.italics, strike: !!fmt.strike, ...(fmt.underline ? { underline: {} } : {}) })); return; }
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
      if (tag === 'p' || tag === 'div') { current = null; node.childNodes.forEach(c => block(c, level, list)); current = null; return; }
      if (tag === 'ul' || tag === 'ol') { current = null; const ref = tag === 'ol' ? (opts.nextList?.() ?? `num-${listCounter++}`) : 'bullets'; node.childNodes.forEach(c => block(c, list ? level + 1 : 0, { ordered: tag === 'ol', ref })); current = null; return; }
      if (tag === 'li') {
        current = null; const b: Block = { children: [], ...(list ? { list: { ...list, level } } : {}) }; blocks.push(b);
        node.childNodes.forEach(c => { if (c instanceof HTMLElement && /^(ul|ol|table)$/i.test(c.tagName)) { block(c, level, list); } else if (c instanceof HTMLElement && /^(P|DIV)$/.test(c.tagName)) { if (b.children.length) b.children.push(new TextRun({ break: 1 })); c.childNodes.forEach(cc => inline(cc, {}, b.children)); } else inline(c, {}, b.children); });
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
    const width = opts.width ?? CONTENT;
    const columnWidths = Array.from({ length: columns }, (_, k) => Math.floor(width / columns) + (k < width % columns ? 1 : 0));
    return new Table({ width: { size: width, type: WidthType.DXA }, columnWidths, rows: trs.map(tr => new TableRow({ tableHeader: [...tr.children].every(c => c.tagName === 'TH'), children: Array.from({ length: columns }, (_, k) => {
      const source = tr.children[k];
      const content = withTail(richToParagraphs(source?.innerHTML ?? '', { ...base, bold: Boolean(base.bold || source?.tagName === 'TH') }, { ...opts, prefix: '', width: Math.max(1, columnWidths[k]! - 200) }));
      return new TableCell({ width: { size: columnWidths[k]!, type: WidthType.DXA }, ...(source?.tagName === 'TH' ? { shading: { fill: 'F5F6FF', type: ShadingType.CLEAR } } : {}), borders: { top: THIN, bottom: THIN, left: THIN, right: THIN }, margins: { top: 100, bottom: 100, left: 100, right: 100 }, children: content.length ? content : [new Paragraph('')] });
    }) })) });
  };
  return blocks.filter(b => b.table || b.children.length).map((b, i) => b.table ? wordTable(b.table) : new Paragraph({
    children: [...(i === 0 && opts.prefix ? [text(opts.prefix, { bold: true, color: base.color ?? INK })] : []), ...b.children], spacing: { after: 90, line: 360 }, keepLines: false, widowControl: true, keepNext: !!opts.keepNext, ...(opts.alignment ? { alignment: opts.alignment } : {}),
    ...(b.list ? { numbering: { reference: b.list.ref, level: Math.min(b.list.level, 2) } } : {}),
  }));
}

const text = (t: string, o: { bold?: boolean; size?: number; color?: string } = {}) => new TextRun({ text: t, font: FONT, size: o.size ?? 24, bold: !!o.bold, color: o.color ?? INK });
const heading = (t: string, size = 30) => new Paragraph({ children: [text(t, { bold: true, size })], spacing: { before: 300, after: 180 }, keepNext: true, keepLines: true });
/** Word needs a paragraph after a table that ends a cell. */
const withTail = (items: Flow[]): Flow[] => items.at(-1) instanceof Table ? [...items, new Paragraph('')] : items;
const plainText = (html: string) => new DOMParser().parseFromString(html.replace(/<span data-tex="([^"]*)"><\/span>/g, '$1'), 'text/html').body.textContent?.replace(/\s+/g, ' ').trim() ?? '';

export function buildPlanDocument(p: EditorPlan, { free = Boolean(p.freeInput) }: { free?: boolean } = {}) {
  const L = p.labels;
  let listCounter = 0;
  const rich = (html: string, base: Parameters<typeof richToParagraphs>[1] = {}, opts: Parameters<typeof richToParagraphs>[2] = {}) => richToParagraphs(html, base, { ...opts, nextList: () => `num-${listCounter++}` });
  const cardCell = (m: (typeof MATERIAL_CHOICES)[number]) => new TableCell({
    width: { size: CONTENT / 2, type: WidthType.DXA }, margins: { top: 180, bottom: 180, left: 180, right: 180 },
    shading: { fill: 'F0F2FF', type: ShadingType.CLEAR }, borders: { top: THIN, bottom: THIN, left: THIN, right: THIN },
    children: [new Paragraph({ children: [text(`${m.checked ? '☑' : '☐'} ${m.title}`, { bold: true })] })],
  });
  const rows: TableRow[] = [];
  for (let i = 0; i < MATERIAL_CHOICES.length; i += 2) {
    rows.push(new TableRow({ cantSplit: true, children: MATERIAL_CHOICES.slice(i, i + 2).map(cardCell) }));
  }
  // Only the stage lead is indivisible; subsequent paragraphs can flow to the next page.
  const stageRows = p.stages.flatMap((s, i) => {
    const stageRich = (html: string, opts: Parameters<typeof richToParagraphs>[2] = {}, base: Parameters<typeof richToParagraphs>[1] = {}) => rich(html, base, { ...opts, width: CONTENT - 1160 });
    const scenario = stageRich(s.scenario);
    const lead = scenario.shift() ?? new Paragraph('');
    const cell = (content: Flow[], time = '') => { const children = withTail(content); return new TableRow({ children: [
      new TableCell({ width: { size: 1000, type: WidthType.DXA }, borders: { top: NONE, bottom: NONE, left: NONE, right: THIN }, margins: { top: 0, bottom: 0, left: 0, right: 100 }, children: [new Paragraph({ children: [text(time, { bold: true })] })] }),
      new TableCell({ width: { size: CONTENT - 1000, type: WidthType.DXA }, borders: { top: NONE, bottom: NONE, left: NONE, right: NONE }, margins: { top: 0, bottom: 60, left: 160, right: 0 }, children }),
    ] }); };
    const goal = plainText(s.goal) ? stageRich(s.goal, { keepNext: true, prefix: 'Цель этапа: ' }, { color: SECONDARY }) : [];
    return [
      new TableRow({ cantSplit: true, children: [
        new TableCell({ width: { size: 1000, type: WidthType.DXA }, borders: { top: NONE, bottom: NONE, left: NONE, right: THIN }, margins: { top: 120, bottom: 0, left: 0, right: 100 }, children: [new Paragraph({ children: [text(`${s.minutes} мин`, { bold: true, color: SECONDARY })] })] }),
        new TableCell({ width: { size: CONTENT - 1000, type: WidthType.DXA }, borders: { top: NONE, bottom: NONE, left: NONE, right: NONE }, margins: { top: 120, bottom: 60, left: 160, right: 0 }, children: [
          new Paragraph({ children: [text(`Этап ${i + 1}. ${s.title}`, { bold: true, size: 27 })], keepNext: true, keepLines: true, spacing: { after: 90 } }), ...goal,
          new Paragraph({ children: [text('Действия учителя', { bold: true })], keepNext: true }), ...withTail([lead]),
        ] }),
      ] }),
      ...scenario.map(paragraph => cell([paragraph])),
      ...([['Действия учеников', s.students], ['Результат этапа', s.result], ['Материалы', s.materials]] as const).filter(([label, value]) => label !== 'Материалы' || Boolean(plainText(value ?? '') && plainText(value ?? '') !== '—')).flatMap(([label, value]) => [cell([new Paragraph({ children: [text(label, { bold: true })], keepNext: true })]), ...stageRich(value ?? '').map(paragraph => cell([paragraph]))]),
      ...(i === p.stages.length - 1 && plainText(p.homework) ? [cell([new Paragraph({ children: [text(L.homework, { bold: true })], keepNext: true, spacing: { before: 120 } })]), ...stageRich(p.homework).map(paragraph => cell([paragraph]))] : []),
    ];
  });
  const children = [
        ...(!free ? [new Paragraph({ children: [text(`${p.header.subject} ${className(p.header.grade)}`, { color: '1A49C9' })], keepNext: true, spacing: { after: 120 } })] : []),
        new Paragraph({ children: [text(p.header.title, { bold: true, size: 36 })], keepNext: true, spacing: { after: 120 } }),
        new Paragraph({ children: [text(`${lessonTypeLabel(p.header.lessonType)} · ${p.header.durationMinutes} минут`)], spacing: { after: 180 } }),
        ...(!free ? rich(p.header.goal, {}, { prefix: 'Цель урока — ' }) : []),
        heading('Материалы к уроку'),
        new Table({ width: { size: CONTENT, type: WidthType.DXA }, columnWidths: [CONTENT / 2, CONTENT / 2], rows }),
        heading(tasksTitle(free)),
        ...(free ? [heading('Цель урока', 27), ...rich(p.header.goal)] : []),
        heading('Ключевые понятия', 27), ...rich(p.concepts),
        ...(plainText(p.newConcepts) ? [heading('Новые понятия', 27), ...rich(p.newConcepts)] : []),
        heading('Планируемые результаты', 27),
        ...p.results.flatMap(r => [...(p.results.length > 1 ? [new Paragraph({ children: [text(r.label, { bold: true, color: SECONDARY })], keepNext: true, spacing: { before: 120 } })] : []), ...rich(r.content)]),
        heading('Задачи урока', 27), ...rich(p.objectives),
        heading(`Ход урока · ${p.stages.reduce((a, s) => a + s.minutes, 0)} минут`),
        new Table({ width: { size: CONTENT, type: WidthType.DXA }, columnWidths: [1000, CONTENT - 1000], rows: stageRows, borders: { top: NONE, bottom: NONE, left: NONE, right: NONE, insideHorizontal: NONE, insideVertical: NONE } }),
        ...(plainText(p.content) ? [heading(L.content), ...rich(p.content)] : []),
      ];
  const doc = new Document({
    creator: 'Урок по плану', title: plainText(p.header.title),
    styles: { default: { document: { run: { font: FONT, size: 24, color: INK } } } },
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

export async function planDocxBlob(p: EditorPlan, options: { free?: boolean } = {}): Promise<Blob> {
  return Packer.toBlob(buildPlanDocument(p, options));
}
