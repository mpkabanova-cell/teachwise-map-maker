// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { LessonView } from './lesson-view';
import { TechCard } from './tech-card';
import { planToEditor } from '@/lib/plan-model';
import type { Plan } from '@/lib/lesson-plan';

const plan: Plan = {
  lesson: { number: 1, title: 'Числа', subject: 'Алгебра', grade: '7 класс', section: 'Выражения', lessonType: 'урок открытия нового знания', durationMinutes: 45, quarter: 1, week: 1 },
  goal: { content: 'Сравнить числа' }, objectives: { content: 'Сравнение' }, plannedResults: { title: '', table: '' }, keyConcepts: { title: '', table: '' }, prerequisites: { title: '', content: '' },
  lessonContent: { title: '', content: '' }, homework: { content: 'Упражнение' },
  lessonStages: [{ id: 's1', durationMinutes: 45, content: '### 1. Сравнение\n**Цель этапа:** Проверить сравнение\n**Деятельность учителя**\nПокажите числовую прямую.\n**Деятельность учащихся**\nСравнивают два числа в парах.\n**Материалы:**\nРабочий лист для каждой пары.\n**Результат этапа:**\nОбъясняют порядок чисел на прямой.' }],
};
afterEach(cleanup);

describe('В обоих режимах каждый этап содержит действия учителя, учеников, материалы и результат', () => {
  it('Учитель видит отдельные поля этапа в плане урока', () => {
    const editor = planToEditor(plan);
    render(<LessonView info={{ title: 'Числа', subject: 'Алгебра', grade: '7 класс', lessonType: editor.header.lessonType, durationMinutes: 45 }} plan={editor} status="ready" free={false} update={() => {}} onDownload={() => {}} onDelete={() => {}} onRegenerate={() => {}} regenerating={false} canUndoRegenerate={false} onUndoRegenerate={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Развернуть ход урока' }));
    expect(screen.getByLabelText('Действия учеников этапа 1').textContent).toBe('Сравнивают два числа в парах.');
    expect(screen.getByLabelText('Материалы этапа 1').textContent).toBe('Рабочий лист для каждой пары.');
    expect(screen.getByLabelText('Результат этапа 1').textContent).toBe('Объясняют порядок чисел на прямой.');
    expect(screen.getByLabelText('Сценарий этапа 1').textContent).toBe('Покажите числовую прямую.');
  });
  it('Учитель видит отдельные поля этапа в технологической карте', () => {
    render(<TechCard plan={plan} />);
    expect(screen.getByText('Сравнивают два числа в парах.', { exact: true })).toBeDefined();
    expect(screen.getByText('Рабочий лист для каждой пары.', { exact: true })).toBeDefined();
    expect(screen.getByText('Объясняют порядок чисел на прямой.', { exact: true })).toBeDefined();
  });
});