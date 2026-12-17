import { useEffect, useLayoutEffect, useRef, useState, type ElementType } from 'react';
import katex from 'katex';
import { Braces, Image as ImageIcon, Link2, List, ListOrdered, Minus, Radical, Strikethrough, Subscript, Superscript } from 'lucide-react';
import aiOrb from '@/assets/ai-orb.webp.asset.json';
import { Button } from '@/components/ui/button';
import type { PlanFragment } from '@/lib/assistant-plan';

const ALLOWED = new Set(['p', 'br', 'strong', 'em', 'u', 's', 'ul', 'ol', 'li', 'a', 'span', 'table', 'thead', 'tbody', 'tr', 'th', 'td']);
const RENAME: Record<string, string> = { b: 'strong', i: 'em', strike: 's', del: 's', div: 'p', h1: 'p', h2: 'p', h3: 'p', h4: 'p' };

/** Keeps only the supported formatting; formulas survive as <span data-tex>. Converts Word inline styles. */
export function sanitizeHtml(html: string): string {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const out = document.createElement('div');
  const copy = (node: Node, target: Node) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === 3) { target.appendChild(document.createTextNode(child.textContent ?? '')); continue; }
      if (!(child instanceof HTMLElement)) continue;
      const raw = child.tagName.toLowerCase();
      if (['style', 'script', 'meta', 'title', 'xml'].includes(raw)) continue;
      if (child.dataset['tex'] !== undefined) { const s = document.createElement('span'); s.dataset['tex'] = child.dataset['tex']; target.appendChild(s); continue; }
      if (child.classList.contains('katex')) { const ann = child.querySelector('annotation[encoding="application/x-tex"]'); if (ann) { const s = document.createElement('span'); s.dataset['tex'] = ann.textContent ?? ''; target.appendChild(s); } continue; }
      let tag = RENAME[raw] ?? raw;
      const style = child.getAttribute('style') ?? '';
      if (raw === 'p' && /mso-list/i.test(style + child.className)) tag = 'p';
      let el: HTMLElement | null = ALLOWED.has(tag) && tag !== 'span' ? document.createElement(tag) : null;
      let inner: HTMLElement | Node = el ?? target;
      const wrap = (t: string) => { const w = document.createElement(t); (inner as HTMLElement | Node).appendChild(w); if (!el) { el = w; } inner = w; };
      if (el && tag === 'a') { const href = child.getAttribute('href') ?? ''; if (/^(https?:|mailto:)/i.test(href)) el.setAttribute('href', href); }
      if (el) target.appendChild(el);
      if (/font-weight:\s*(bold|[6-9]00)/i.test(style) && tag !== 'strong') wrap('strong');
      if (/font-style:\s*italic/i.test(style) && tag !== 'em') wrap('em');
      if (/text-decoration[^;]*underline/i.test(style) && tag !== 'u') wrap('u');
      if (/text-decoration[^;]*line-through/i.test(style) && tag !== 's') wrap('s');
      if (!el) { const frag = document.createElement('span'); copy(child, frag); while (frag.firstChild) target.appendChild(frag.firstChild); }
      else copy(child, inner);
    }
  };
  const body = doc.body.firstChild;
  if (body) copy(body, out);
  return out.innerHTML.replace(/<p><\/p>/g, '');
}

export function texError(tex: string): string | null {
  try { katex.renderToString(tex, { throwOnError: true }); return null; } catch (e) { return String((e as Error).message).replace(/^KaTeX parse error:\s*/, ''); }
}

function renderMath(span: HTMLElement) {
  const tex = span.dataset['tex'] ?? '';
  span.contentEditable = 'false';
  span.className = 'rich-math';
  span.title = 'Нажмите, чтобы изменить формулу';
  try { katex.render(tex.replace(/\\frac(?=\s*\{)/g, '\\dfrac'), span, { throwOnError: true }); span.removeAttribute('data-error'); }
  catch { span.textContent = tex; span.dataset['error'] = '1'; }
  span.dataset['rendered'] = tex;
}
export function hydrateMath(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>('span[data-tex]').forEach(s => { if (s.dataset['rendered'] !== s.dataset['tex']) renderMath(s); });
}
function serialize(root: HTMLElement) {
  const clone = root.cloneNode(true) as HTMLElement;
  clone.querySelectorAll<HTMLElement>('span[data-tex]').forEach(s => { const n = document.createElement('span'); n.dataset['tex'] = s.dataset['tex'] ?? ''; s.replaceWith(n); });
  return sanitizeHtml(clone.innerHTML);
}

/** Inline-editable rich field: a click places the caret, selection shows the floating toolbar. */
export function Editable({ value, onChange, as = 'div', className = '', placeholder, singleLine = false, label, field }: { value: string; onChange: (html: string) => void; as?: ElementType; className?: string; placeholder?: string; singleLine?: boolean; label: string; /** The plan JSON field this text belongs to: locates selections and assistant changes. */ field?: string | undefined }) {
  const ref = useRef<HTMLElement>(null);
  const last = useRef<string | null>(null);
  const Tag = as;
  useLayoutEffect(() => {
    const el = ref.current; if (!el || last.current === value) return;
    if (singleLine) el.textContent = value; else { el.innerHTML = value; hydrateMath(el); }
    last.current = value;
  }, [value, singleLine]);
  const emit = () => {
    const el = ref.current; if (!el) return;
    if (singleLine) { const text = (el.textContent ?? '').replace(/\u00a0/g, ' '); if (text === last.current) return; last.current = text; onChange(text); return; }
    hydrateMath(el); const html = serialize(el); if (html === last.current) return; last.current = html; onChange(html);
  };
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.addEventListener('flush-plan-field', emit);
    return () => el.removeEventListener('flush-plan-field', emit);
  });
  return <Tag ref={ref} data-rich="" data-field={field} contentEditable suppressContentEditableWarning role="textbox" aria-label={label} aria-multiline={!singleLine} data-placeholder={placeholder}
    className={`rich-editable ${className}`}
    onInput={emit} onBlur={emit}
    onKeyDown={(e: React.KeyboardEvent) => { if (singleLine && e.key === 'Enter') e.preventDefault(); }}
    onPaste={(e: React.ClipboardEvent) => {
      e.preventDefault();
      const html = e.clipboardData.getData('text/html');
      const text = e.clipboardData.getData('text/plain');
      if (html && !singleLine) document.execCommand('insertHTML', false, sanitizeHtml(html));
      else document.execCommand('insertText', false, singleLine ? text.replace(/\s*\n\s*/g, ' ') : text);
    }} />;
}

function rootOf(node: Node | null): HTMLElement | null {
  const el = node instanceof HTMLElement ? node : node?.parentElement ?? null;
  return el?.closest<HTMLElement>('[data-rich]') ?? null;
}

/** The selected text split by the plan fields it covers; formulas are returned as their LaTeX source. */
export function selectedFragments(): PlanFragment[] {
  const sel = document.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return [];
  const range = sel.getRangeAt(0);
  const fragments: PlanFragment[] = [];
  document.querySelectorAll<HTMLElement>('[data-rich][data-field]').forEach(el => {
    if (!range.intersectsNode(el)) return;
    const whole = document.createRange(); whole.selectNodeContents(el);
    const part = range.cloneRange();
    if (part.compareBoundaryPoints(Range.START_TO_START, whole) < 0) part.setStart(whole.startContainer, whole.startOffset);
    if (part.compareBoundaryPoints(Range.END_TO_END, whole) > 0) part.setEnd(whole.endContainer, whole.endOffset);
    const holder = document.createElement('div');
    holder.appendChild(part.cloneContents());
    holder.querySelectorAll<HTMLElement>('span[data-tex]').forEach(span => span.replaceWith(`\\(${span.dataset['tex'] ?? ''}\\)`));
    holder.querySelectorAll('p, li, br, tr').forEach(block => block.after('\n'));
    const text = (holder.textContent ?? '').replace(/\u00a0/g, ' ').replace(/[ \t]*\n\s*/g, '\n').trim();
    if (text) fragments.push({ field: el.dataset['field'] ?? '', text });
  });
  return fragments;
}

/** One floating toolbar for all editable fields + formula editor; the orb sends the selection to the assistant. */
export function FormatToolbar({ onAskAssistant }: { onAskAssistant?: ((fragments: PlanFragment[]) => void) | undefined } = {}) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [math, setMath] = useState<{ span: HTMLElement; tex: string; top: number; left: number } | null>(null);
  useEffect(() => {
    const onSel = () => {
      const sel = document.getSelection();
      if (!sel || sel.rangeCount === 0 || sel.isCollapsed || !rootOf(sel.anchorNode)) { setPos(null); return; }
      const r = sel.getRangeAt(0).getBoundingClientRect();
      setPos({ top: Math.max(8, r.top - 60), left: Math.min(window.innerWidth - 580, Math.max(8, r.left)) });
    };
    const onClick = (e: MouseEvent) => {
      const span = (e.target as HTMLElement).closest?.<HTMLElement>('span[data-tex]');
      if (span && rootOf(span)) { const r = span.getBoundingClientRect(); setMath({ span, tex: span.dataset['tex'] ?? '', top: r.bottom + 6, left: Math.min(window.innerWidth - 340, r.left) }); }
    };
    document.addEventListener('selectionchange', onSel);
    document.addEventListener('click', onClick);
    window.addEventListener('scroll', onSel, true);
    return () => { document.removeEventListener('selectionchange', onSel); document.removeEventListener('click', onClick); window.removeEventListener('scroll', onSel, true); };
  }, []);
  const cmd = (name: string, arg?: string) => (e: React.MouseEvent) => { e.preventDefault(); document.execCommand(name, false, arg); };
  const insertFormula = (e: React.MouseEvent) => {
    e.preventDefault();
    const sel = document.getSelection(); const root = rootOf(sel?.anchorNode ?? null); if (!sel || !root) return;
    const tex = sel.toString().trim() || '\\frac{1}{2}';
    const id = `m${Date.now()}`;
    document.execCommand('insertHTML', false, `<span data-tex="${tex.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')}" id="${id}"></span>&nbsp;`);
    const span = root.querySelector<HTMLElement>(`#${id}`);
    if (span) { span.removeAttribute('id'); hydrateMath(root); root.dispatchEvent(new Event('input', { bubbles: true })); const r = span.getBoundingClientRect(); setMath({ span, tex, top: r.bottom + 6, left: r.left }); }
  };
  const applyMath = () => {
    if (!math || texError(math.tex)) return;
    math.span.dataset['tex'] = math.tex; renderMath(math.span);
    rootOf(math.span)?.dispatchEvent(new Event('input', { bubbles: true }));
    setMath(null);
  };
  const B = ({ label, onDown, children }: { label: string; onDown?: (e: React.MouseEvent) => void; children: React.ReactNode }) =>
    <button type="button" aria-label={label} title={onDown ? label : 'Скоро'} disabled={!onDown} onMouseDown={onDown ?? (e => e.preventDefault())} className="ds-tool">{children}</button>;
  const err = math ? texError(math.tex) : null;
  return <>
    {pos && <div role="toolbar" aria-label="Форматирование" className="ds-toolbar" style={{ top: pos.top, left: pos.left }} onMouseDown={e => e.preventDefault()}>
      <B label="Полужирный (Ctrl+B)" onDown={cmd('bold')}><b>Ж</b></B>
      <B label="Курсив (Ctrl+I)" onDown={cmd('italic')}><i>К</i></B>
      <B label="Подчёркнутый (Ctrl+U)" onDown={cmd('underline')}><u>Ч</u></B>
      <B label="Зачёркнутый" onDown={cmd('strikeThrough')}><Strikethrough size={18} strokeWidth={2} /></B>
      <B label="Формула" onDown={insertFormula}><Radical size={18} strokeWidth={2} /></B>
      <B label="Код"><Braces size={18} strokeWidth={2} /></B>
      <B label="Надстрочный"><Superscript size={18} strokeWidth={2} /></B>
      <B label="Подстрочный"><Subscript size={18} strokeWidth={2} /></B>
      <B label="Изображение"><ImageIcon size={18} strokeWidth={2} /></B>
      <span className="ds-tool-divider" />
      <B label="Маркированный список" onDown={cmd('insertUnorderedList')}><List size={18} strokeWidth={2} /></B>
      <B label="Нумерованный список" onDown={cmd('insertOrderedList')}><ListOrdered size={18} strokeWidth={2} /></B>
      <B label="Ссылка" onDown={e => { e.preventDefault(); const url = window.prompt('Адрес ссылки', 'https://'); if (url && /^(https?:|mailto:)/i.test(url)) document.execCommand('createLink', false, url); }}><Link2 size={18} strokeWidth={2} /></B>
      <B label="Разделитель"><Minus size={18} strokeWidth={2} /></B>
      <B label="ИИ-помощник" {...(onAskAssistant ? { onDown: (e: React.MouseEvent) => { e.preventDefault(); const fragments = selectedFragments(); if (fragments.length) onAskAssistant(fragments); } } : {})}><img src={aiOrb.url} alt="" width={24} height={24} /></B>
    </div>}
    {math && <div className="fixed z-50 w-80 rounded-lg border bg-popover p-3 shadow-lg" style={{ top: math.top, left: math.left }} role="dialog" aria-label="Изменить формулу">
      <label className="mb-1 block text-xs font-semibold text-muted-foreground">Формула (LaTeX), дробь: \frac{'{'}1{'}'}{'{'}2{'}'}</label>
      <input autoFocus value={math.tex} onChange={e => setMath({ ...math, tex: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') applyMath(); if (e.key === 'Escape') setMath(null); }} className="w-full rounded border bg-background px-2 py-1 font-mono text-sm" aria-invalid={!!err} />
      <div className="mt-2 min-h-8 text-center" dangerouslySetInnerHTML={{ __html: err ? '' : katex.renderToString(math.tex.replace(/\\frac(?=\s*\{)/g, '\\dfrac'), { throwOnError: false }) }} />
      {err && <p role="alert" className="text-xs text-destructive">Ошибка в формуле: {err}</p>}
      <div className="mt-2 flex justify-end gap-2"><Button type="button" size="sm" variant="ghost" onClick={() => setMath(null)}>Отмена</Button><Button type="button" size="sm" disabled={!!err} onClick={applyMath}>Готово</Button></div>
    </div>}
  </>;
}
