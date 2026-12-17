import type { PlanChanges } from '@/lib/assistant-plan';

const NAME = 'plan-change';
type Registry = { set: (name: string, value: unknown) => void; delete: (name: string) => void };
const registry = () => typeof CSS === 'undefined' ? undefined : (CSS as unknown as { highlights?: Registry }).highlights;
const HighlightCtor = () => (globalThis as unknown as { Highlight?: new (...ranges: Range[]) => unknown }).Highlight;

/** Text of a block with formulas as their LaTeX source, so a rendered formula equals its stored form. */
function textOf(node: Element): string {
  const copy = node.cloneNode(true) as Element;
  copy.querySelectorAll<HTMLElement>('span[data-tex]').forEach(span => span.replaceWith(`\\(${span.dataset['tex'] ?? ''}\\)`));
  return (copy.textContent ?? '').replace(/\s+/g, ' ').trim();
}
/** Paragraphs, list items and table cells that hold text directly; a field without any is one block itself. */
function blocks(root: Element): Element[] {
  const found = [...root.querySelectorAll('p, li, td, th')].filter(el => !el.querySelector('p, li, td, th'));
  return found.length ? found : [root];
}

/**
 * Highlights what the assistant changed against the previous version without touching the plan's own markup:
 * changed paragraphs and list items inside a rewritten field, whole fields where the browser cannot paint ranges.
 * Returns the first changed element.
 */
export function paintChanges(root: ParentNode, changes: PlanChanges | undefined): Element | undefined {
  root.querySelectorAll('[data-changed]').forEach(el => el.removeAttribute('data-changed'));
  const highlights = registry();
  const Highlight = HighlightCtor();
  const ranges: Range[] = [];
  let first: Element | undefined;
  for (const [field, before] of Object.entries(changes ?? {})) {
    const el = root.querySelector(`[data-field="${field.replace(/["\\]/g, '\\$&')}"]`);
    if (!el) continue;
    first ??= el;
    if (!highlights || !Highlight || el instanceof HTMLInputElement) { el.setAttribute('data-changed', ''); continue; }
    // Parsed inertly: the previous content is only read as text.
    const holder = new DOMParser().parseFromString(`<div>${before}</div>`, 'text/html').body;
    const old = new Set(blocks(holder).map(textOf));
    for (const block of blocks(el)) {
      if (old.has(textOf(block)) || !textOf(block)) continue;
      const range = document.createRange();
      range.selectNodeContents(block);
      ranges.push(range);
    }
  }
  if (highlights && Highlight) { if (ranges.length) highlights.set(NAME, new Highlight(...ranges)); else highlights.delete(NAME); }
  return first;
}
