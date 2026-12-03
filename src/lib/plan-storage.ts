import { toEditorPlan, type EditorPlan } from './plan-model';

const KEY = (id: string) => `lesson-plan-draft:${id}`;
const LAST = 'lesson-plan-last';
/** Set sessionStorage 'plan-save-fail' = '1' to simulate a write failure. */
const FAIL = 'plan-save-fail';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export function loadDraft(id: string): EditorPlan | null {
  try { const raw = localStorage.getItem(KEY(id)); return raw ? toEditorPlan(JSON.parse(raw).plan) : null; } catch { return null; }
}
export function lastOpenedId(): string | null { try { return localStorage.getItem(LAST); } catch { return null; } }
export function forgetLastOpened() { try { localStorage.removeItem(LAST); } catch { /* ignore */ } }

/** Debounced autosave; a late write never overwrites a newer edit (sequence check before writing). */
export function createAutosave(onStatus: (s: SaveStatus) => void, delay = 500) {
  let seq = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: EditorPlan | null = null;
  const write = async (plan: EditorPlan, mySeq: number) => {
    await Promise.resolve();
    if (mySeq !== seq) return; // a newer edit is queued
    try {
      if (sessionStorage.getItem(FAIL) === '1') throw new Error('simulated');
      localStorage.setItem(KEY(plan.id), JSON.stringify({ seq: mySeq, savedAt: Date.now(), plan }));
      localStorage.setItem(LAST, plan.id);
      if (mySeq === seq) { pending = null; onStatus('saved'); }
    } catch { if (mySeq === seq) onStatus('error'); }
  };
  // A refresh must not discard the pending debounce.
  const flush = () => {
    if (!pending) return;
    try {
      localStorage.setItem(KEY(pending.id), JSON.stringify({ seq, savedAt: Date.now(), plan: pending }));
      localStorage.setItem(LAST, pending.id);
    } catch { /* Keep the normal retry path for storage failures. */ }
  };
  return {
    flush,
    schedule(plan: EditorPlan) { pending = plan; const my = ++seq; onStatus('saving'); clearTimeout(timer); timer = setTimeout(() => void write(plan, my), delay); },
    now(plan: EditorPlan) { pending = plan; const my = ++seq; clearTimeout(timer); onStatus('saving'); void write(plan, my); },
    retry() { if (pending) this.now(pending); },
  };
}

/** Immediate write for a plan generated in the background (the shared autosave queue may belong to another lesson). */
export function saveDraft(plan: EditorPlan): boolean {
  try { localStorage.setItem(KEY(plan.id), JSON.stringify({ seq: 0, savedAt: Date.now(), plan })); return true; } catch { return false; }
}
export function deleteDraft(id: string) {
  try { localStorage.removeItem(KEY(id)); if (localStorage.getItem(LAST) === id) localStorage.removeItem(LAST); } catch { /* ignore */ }
}
export function hasDraft(id: string): boolean {
  try { return localStorage.getItem(KEY(id)) !== null; } catch { return false; }
}
/** Every saved draft id, including ones made before «Мои уроки» existed. */
export function listDraftIds(): string[] {
  try { return Object.keys(localStorage).filter(k => k.startsWith('lesson-plan-draft:')).map(k => k.slice('lesson-plan-draft:'.length)); } catch { return []; }
}
