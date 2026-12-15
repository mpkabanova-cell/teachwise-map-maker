// @vitest-environment jsdom
import { createElement } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Route } from './index';
import { requestLessonPlan } from '@/lib/generation-api';
import { getLessons, lessonDisplayTitle, lessonPlanId } from '@/lib/lesson-data';
import { stageSpecFor, type Plan } from '@/lib/lesson-plan';
import { loadDraft } from '@/lib/plan-storage';

vi.mock('@/lib/generation-api', () => ({ requestLessonPlan: vi.fn() }));
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
HTMLElement.prototype.scrollIntoView = () => {};
afterEach(() => { cleanup(); localStorage.clear(); vi.clearAllMocks(); });

function mount() {
  const Component = Route.options.component;
  if (!Component) throw new Error('Missing page');
  return render(createElement(Component));
}
async function choose(dialog: HTMLElement, label: string, option: string) {
  fireEvent.click(within(dialog).getByRole('combobox', { name: label }));
  fireEvent.click(await within(dialog).findByRole('option', { name: option }));
}

it('persists the old version selected in the dialog and reuses it for regeneration after reopening', async () => {
  const lesson = getLessons('Математика', '6 класс')[0];
  if (!lesson) throw new Error('Missing lesson');
  const schema = stageSpecFor(lesson.lessonType, 45, 'old');
  if (!schema) throw new Error('Missing old stage schema');
  const plan: Plan = {
    lesson: { number: 1, title: lesson.lessonTopic, subject: lesson.subject, grade: lesson.grade, section: lesson.unitTopic, lessonType: lesson.lessonType, durationMinutes: 45, quarter: lesson.quarter, week: lesson.week },
    goal: { content: lesson.goal }, objectives: { content: 'Применить способ.' },
    plannedResults: { title: 'Результаты', table: '| Группа | Содержание |\n|---|---|\n| Предметные | Решают задачу. |' },
    keyConcepts: { title: 'Понятия', table: '| Основные понятия | Новые понятия |\n|---|---|\n| Среднее арифметическое | — |' },
    prerequisites: { title: 'Опорные знания', content: 'Сложение.' },
    lessonStages: schema.names.map((name, i) => ({ id: `stage-${i + 1}`, durationMinutes: schema.minutes[i] ?? 0, content: `### ${i + 1}. ${name}\n**Цель этапа:** Проверить способ.\n**Деятельность учителя**\nПредложите задачу.\n**Деятельность учащихся**\nРешают задачу.\n**Результат этапа:** Получен ответ.` })),
    lessonContent: { title: 'Содержание', content: 'Содержание распределено по этапам урока.' }, homework: { content: '' },
  };
  vi.mocked(requestLessonPlan).mockResolvedValue(plan);
  const first = mount();
  const dialog = await screen.findByRole('dialog', { name: 'Создание урока' });
  await choose(dialog, 'Предмет', 'Математика');
  await choose(dialog, 'Параллель', '6');
  fireEvent.change(within(dialog).getByRole('combobox', { name: 'Тема урока*' }), { target: { value: lessonDisplayTitle(lesson) } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Показать дополнительные настройки' }));
  await choose(dialog, 'Версия промпта', 'Старая версия');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Создать урок' }));
  const expected = { subject: 'Математика', grade: '6 класс', lessonNumber: 1, durationMinutes: 45, promptVersion: 'old' };
  const id = lessonPlanId(lesson.subject, lesson.grade, 1);
  await waitFor(() => expect(loadDraft(id)?.generationInput).toEqual(expected));
  expect(requestLessonPlan).toHaveBeenCalledWith(expected, expect.any(Function));
  first.unmount();
  mount();
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(lessonDisplayTitle(lesson)) }));
  fireEvent.click(await screen.findByRole('button', { name: 'Перегенерировать' }));
  fireEvent.click(screen.getByRole('button', { name: 'Обновить ход урока' }));
  await waitFor(() => expect(requestLessonPlan).toHaveBeenCalledTimes(2));
  expect(vi.mocked(requestLessonPlan).mock.calls[1]?.[0]).toEqual(expected);
});