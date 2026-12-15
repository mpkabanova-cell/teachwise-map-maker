import type { ModelExchange } from './generation-api';

/** Prototype-only record of what was sent to the model and what came back, per lesson. */
export type LessonTrace = { id: string; at: number; exchanges: ModelExchange[] };

const KEY = 'lesson-model-trace:v1';
/** Requests are large (the whole prompt and course program), so only the latest lessons survive a reload. */
const STORED = 2;
let memory: LessonTrace[] | undefined;
let version = 0;
const listeners = new Set<() => void>();

function all(): LessonTrace[] {
  if (memory) return memory;
  try { const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]'); memory = Array.isArray(saved) ? saved as LessonTrace[] : []; }
  catch { memory = []; }
  return memory;
}

export function saveTrace(id: string, exchanges: ModelExchange[]) {
  if (!exchanges.length) return;
  memory = [{ id, at: Date.now(), exchanges }, ...all().filter(t => t.id !== id)];
  // Drafts share this storage; a full quota must never break saving them.
  try { localStorage.setItem(KEY, JSON.stringify(memory.slice(0, STORED))); }
  catch { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }
  version++; listeners.forEach(l => l());
}
/** The trace of the given lesson, or the latest one when no lesson is open. */
export const loadTrace = (id?: string): LessonTrace | undefined => id ? all().find(t => t.id === id) : all()[0];
export const subscribeTraces = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const traceVersion = () => version;

/** Model output as readable JSON when it is JSON, otherwise exactly as received. */
export function prettyOutput(response: string | null): string {
  if (!response) return '';
  try { return JSON.stringify(JSON.parse(response), null, 2); } catch { return response; }
}
