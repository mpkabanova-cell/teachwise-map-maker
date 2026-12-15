// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LessonView } from './lesson-view';
import { planToEditor } from '@/lib/plan-model';
import type { Plan } from '@/lib/lesson-plan';

afterEach(cleanup);
const plan: Plan = {
  lesson: { number: 1, title: 'Числа', subject: 'Алгебра', grade: '7 класс', section: '', lessonType: 'Комбинированный урок', durationMinutes: 45, quarter: 1, week: 1 },
  goal: { content: 'Сравнить числа' }, objectives: { content: 'Сравнение' }, plannedResults: { title: '', table: '' }, keyConcepts: { title: '', table: '' }, prerequisites: { title: '', content: '' },
  lessonContent: { title: '', content: '' }, homework: { content: '' }, lessonStages: [{ id: 's1', durationMinutes: 45, content: '### 1. Сравнение' }],
};
function mount(onRegenerate: (request?: string) => Promise<boolean>) {
  render(<LessonView info={{ title: 'Числа', subject: 'Алгебра', grade: '7 класс', lessonType: 'Комбинированный урок', durationMinutes: 45 }} plan={planToEditor(plan)} status="ready" free={false} update={() => {}} onDownload={() => {}} onDelete={() => {}} onRegenerate={onRegenerate} regenerating={false} canUndoRegenerate={false} onUndoRegenerate={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'Перегенерировать' }));
}
it('opens a request without generating, then passes the trimmed teacher request', async () => {
  const generate = vi.fn().mockResolvedValue(true);
  mount(generate);
  expect(generate).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Что изменить в ходе урока?'), { target: { value: '  Добавь работу в парах  ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Обновить ход урока' }));
  await waitFor(() => expect(generate).toHaveBeenCalledWith('Добавь работу в парах'));
  await waitFor(() => expect(screen.queryByLabelText('Что изменить в ходе урока?')).toBeNull());
});
it('allows a new variant without a request', async () => {
  const generate = vi.fn().mockResolvedValue(true);
  mount(generate);
  fireEvent.click(screen.getByRole('button', { name: 'Обновить ход урока' }));
  await waitFor(() => expect(generate).toHaveBeenCalledWith(undefined));
});
it('retains the teacher request after failure for retry', async () => {
  const generate = vi.fn().mockResolvedValue(false);
  mount(generate);
  fireEvent.change(screen.getByLabelText('Что изменить в ходе урока?'), { target: { value: 'Замени задания' } });
  fireEvent.click(screen.getByRole('button', { name: 'Обновить ход урока' }));
  await waitFor(() => expect(generate).toHaveBeenCalledWith('Замени задания'));
  expect((screen.getByLabelText('Что изменить в ходе урока?') as HTMLTextAreaElement).value).toBe('Замени задания');
});
it('cancels without sending a generation request', () => {
  const generate = vi.fn().mockResolvedValue(true);
  mount(generate);
  fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
  expect(generate).not.toHaveBeenCalled();
  expect(screen.queryByLabelText('Что изменить в ходе урока?')).toBeNull();
});