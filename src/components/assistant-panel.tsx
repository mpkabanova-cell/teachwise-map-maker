import { ArrowUp, Check, CornerDownRight, LoaderCircle, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import aiOrb from '@/assets/ai-orb.webp.asset.json';
import { RichView } from '@/components/ds-controls';
import { ASSISTANT_REQUEST_LIMIT } from '@/lib/assistant-contract';
import type { PlanFragment } from '@/lib/assistant-plan';
import { mdToRich } from '@/lib/plan-model';

/** One reply in the lesson's dialogue; `quotes` are the plan fragments the teacher selected for it. */
export type ChatEntry = { role: 'user' | 'assistant'; content: string; quotes?: string[] };
export const ASSISTANT_SUGGESTIONS = ['Предложить вариант без устройств', 'Добавить задание повышенной сложности', 'Адаптировать под уровень класса', 'Добавить групповую работу'];

type Props = {
  messages: ChatEntry[]; busy: boolean; fragments: PlanFragment[];
  /** Resolves to false when the request failed, so the teacher's text returns to the field. */
  onSend: (text: string) => Promise<boolean>; onRemoveFragment: (index: number) => void; onClose: () => void;
};

/** «ИИ-помощник» beside the lesson: discusses the open plan and edits it on request. */
export function AssistantPanel({ messages, busy, fragments, onSend, onRemoveFragment, onClose }: Props) {
  const [text, setText] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = log.current; if (el) el.scrollTop = el.scrollHeight; }, [messages.length, busy]);
  useEffect(() => { if (fragments.length) input.current?.focus(); }, [fragments.length]);
  const request = text.trim();
  const send = async () => {
    if (!request || busy) return;
    setText('');
    if (!await onSend(request)) setText(current => current || request);
  };
  return <aside className="ds-assistant" aria-label="ИИ-помощник">
    <div className="ds-assistant-head">
      <img src={aiOrb.url} alt="" width={24} height={24} />
      <h2 className="min-w-0 flex-1 text-base font-medium leading-6">ИИ-помощник</h2>
      <button type="button" className="ds-ghost !p-0" aria-label="Закрыть ИИ-помощника" onClick={onClose}><X size={24} strokeWidth={1.5} aria-hidden /></button>
    </div>
    <div ref={log} className="ds-assistant-log" role="log" aria-label="Диалог с ИИ-помощником">
      {messages.length === 0 && !busy
        ? <div className="mt-auto flex flex-col gap-3">
          <p className="ds-assistant-title">Вы можете изменить урок вручную или с помощью ИИ</p>
          <ul className="flex flex-col">
            {ASSISTANT_SUGGESTIONS.map(suggestion => <li key={suggestion}><button type="button" className="ds-suggest" onClick={() => { setText(suggestion); input.current?.focus(); }}><CornerDownRight size={20} aria-hidden className="shrink-0 text-ds-brand" /><span className="min-w-0">{suggestion}</span></button></li>)}
          </ul>
        </div>
        : messages.map((message, i) => message.role === 'user'
          ? <div key={i} className="ds-msg-user">
            {message.quotes?.map((quote, q) => <blockquote key={q} className="ds-msg-quote">{quote}</blockquote>)}
            <p className="whitespace-pre-wrap">{message.content}</p>
          </div>
          : <RichView key={i} html={mdToRich(message.content)} className="ds-text ds-msg-ai" />)}
      {busy && <p className="flex items-center gap-2 text-base leading-6 text-ds-secondary" role="status"><LoaderCircle size={20} aria-hidden className="text-ds-brand motion-safe:animate-spin" />Помощник отвечает…</p>}
    </div>
    <form className="flex flex-col gap-2 px-4 pb-4" onSubmit={e => { e.preventDefault(); void send(); }}>
      <div className="ds-assistant-input">
        {fragments.length > 0 && <ul className="flex flex-col gap-2" aria-label="Выделенные фрагменты плана">
          {fragments.map((fragment, i) => <li key={i} className="flex items-start gap-2">
            <blockquote className="ds-msg-quote min-w-0 flex-1 line-clamp-3">{fragment.text}</blockquote>
            <button type="button" className="ds-ghost !p-0 text-ds-tertiary" aria-label="Убрать фрагмент" onClick={() => onRemoveFragment(i)}><X size={20} aria-hidden /></button>
          </li>)}
        </ul>}
        <textarea ref={input} value={text} maxLength={ASSISTANT_REQUEST_LIMIT} rows={2} aria-label="Запрос ИИ-помощнику" placeholder="Напишите, с чем вам помочь"
          onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }} />
        <button type="submit" className="ds-assistant-send" aria-label="Отправить" disabled={!request || busy}><ArrowUp size={24} strokeWidth={1.5} aria-hidden /></button>
      </div>
      <p className="text-center text-sm leading-5 text-ds-tertiary">ИИ-помощник может допускать ошибки</p>
    </form>
  </aside>;
}

export type AssistantRating = 'up' | 'down';
type ReviewProps = {
  rating?: AssistantRating | undefined;
  onRate: (rating: AssistantRating) => void;
  onCancel: () => void;
  onAccept: () => void;
};

/** Review of the assistant's edit from the mockup: rate it, keep it, or restore the previous text. */
export function AssistantReviewBar({ rating, onRate, onCancel, onAccept }: ReviewProps) {
  return <div className="ds-assistant-review" role="region" aria-label="Результат изменений ИИ-помощника">
    <span className="ds-review-label">Как вам результат?</span>
    <div className="ds-review-rate">
      <button type="button" className="ds-review-icon" aria-label="Результат понравился" aria-pressed={rating === 'up'} onClick={() => onRate('up')}><ThumbsUp size={24} aria-hidden /></button>
      <button type="button" className="ds-review-icon" aria-label="Результат не понравился" aria-pressed={rating === 'down'} onClick={() => onRate('down')}><ThumbsDown size={24} aria-hidden /></button>
    </div>
    <div className="ds-review-actions">
      <button type="button" className="ds-review-action" onClick={onCancel}><X size={24} aria-hidden />Отменить</button>
      <button type="button" className="ds-review-action" onClick={onAccept}><Check size={24} aria-hidden />Принять</button>
    </div>
  </div>;
}
