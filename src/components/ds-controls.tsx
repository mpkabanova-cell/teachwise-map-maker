import { Check, ChevronDown, ChevronUp } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { hydrateMath, sanitizeHtml } from '@/components/rich-editor';

/** Closes a popup on an outside click or Escape. */
export function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('mousedown', onDown); document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open, close]);
  return ref;
}

export type DsOption = { value: string; label: string; disabled?: boolean; hint?: string };

/** «Dropdown» from the mockup: 48px field on bg-secondary, list with a check on the chosen option. */
export function DsDropdown({ value, options, onChange, placeholder, label, disabled, className = '', trigger }: { value: string | undefined; options: DsOption[]; onChange: (v: string) => void; placeholder?: string; label: string; disabled?: boolean; className?: string; trigger?: (open: boolean, text: string) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  const current = options.find(o => o.value === value);
  const text = current?.label ?? '';
  return <div ref={ref} className={`relative ${className}`}>
    <button type="button" role="combobox" aria-label={label} aria-expanded={open} disabled={disabled} onClick={() => setOpen(o => !o)} className={trigger ? 'inline-flex items-center gap-1' : 'ds-input'}>
      {trigger ? trigger(open, text) : <>
        <span className={`min-w-0 flex-1 truncate ${current ? '' : 'text-ds-tertiary'}`}>{text || placeholder}</span>
        {open ? <ChevronUp size={20} aria-hidden className="shrink-0" /> : <ChevronDown size={20} aria-hidden className="shrink-0" />}
      </>}
    </button>
    {open && <div role="listbox" aria-label={label} className={`ds-options ${trigger ? 'min-w-[280px] right-auto' : ''}`}>
      {options.map(o => <button key={o.value} type="button" role="option" aria-selected={o.value === value} disabled={o.disabled} title={o.hint} onClick={() => { onChange(o.value); setOpen(false); }} className="ds-option disabled:cursor-not-allowed disabled:text-ds-tertiary">
        <span className="min-w-0">{o.label}</span>{o.value === value && <Check size={20} aria-hidden className="shrink-0" />}
      </button>)}
    </div>}
  </div>;
}

/** Read-only rendering of the plan's restricted HTML with formulas. */
export function RichView({ html, className = '' }: { html: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { const el = ref.current; if (!el) return; el.innerHTML = sanitizeHtml(html); hydrateMath(el); }, [html]);
  return <div ref={ref} className={`result-rich ${className}`} />;
}

export const plainText = (html: string) => html.replace(/<span data-tex="([^"]*)"><\/span>/g, '$1').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
