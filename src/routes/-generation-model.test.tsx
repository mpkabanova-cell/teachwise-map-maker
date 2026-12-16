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

it('requires a model, persists it and reuses it for regeneration after reopening', async () => {
  const lesson = getLessons('Математика', '6 класс')[0];
  if (!lesson) throw new Error('Missing lesson');
  const schema = stageSpecFor(lesson.lessonType, 45);
  if (!schema) throw new Error('Missing stage schema');
  const plan: Plan = {
    lesson: { number: 1, title: lesson.lessonTopic, subject: lesson.subject, grade: lesson.grade, section: lesson.unitTopic, lessonType: lesson.lessonType, durationMinutes: 45, quarter: lesson.quarter, week: lesson.week },
    goal: { content: lesson.goal }, objectives: { content: 'Применить способ.' },
    plannedResults: { title: 'Результаты', table: '| Группа | Содержание |\n|---|---|\n| Предметные | Решают задачу. |' },
    keyConcepts: { title: 'Понятия', table: '| Основные понятия | Новые понятия |\n|---|---|\n| Среднее арифметическое | — |' },
    prerequisites: { title: 'Опорные знания', content: 'Сложение.' },
    lessonStages: schema.names.map((name, i) => ({ id: `stage-${i + 1}`, durationMinutes: schema.minutes[i] ?? 0, content: `### ${i + 1}. ${name}\n**Цель этапа:** Проверить способ.\n**Деятельность учителя**\nПредложите задачу.\n**Деятельность учащихся**\nРешают задачу.\n**Результат этапа:** Получен ответ.\n**Материалы:** Рабочий лист.` })),
    lessonContent: { title: 'Содержание', content: 'Содержание распределено по этапам урока.' }, homework: { content: '' },
  };
  vi.mocked(requestLessonPlan).mockResolvedValue(plan);
  const first = mount();
  const dialog = await screen.findByRole('dialog', { name: 'Создание урока' });
  await choose(dialog, 'Предмет', 'Математика');
  await choose(dialog, 'Параллель', '6');
  fireEvent.change(within(dialog).getByRole('combobox', { name: 'Тема урока*' }), { target: { value: lessonDisplayTitle(lesson) } });
  expect((within(dialog).getByRole('button', { name: 'Создать урок' }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Показать дополнительные настройки' }));
  expect(within(dialog).queryByRole('combobox', { name: 'Версия промпта' })).toBeNull();
  await choose(dialog, 'Модель', 'GigaChat/GigaChat-4-708B-A41');
  const create = within(dialog).getByRole('button', { name: 'Создать урок' }) as HTMLButtonElement;
  expect(create.disabled).toBe(false);
  fireEvent.click(create);
  const expected = { subject: 'Математика', grade: '6 класс', lessonNumber: 1, model: 'GigaChat/GigaChat-4-708B-A41', durationMinutes: 45 };
  const id = lessonPlanId(lesson.subject, lesson.grade, 1);
  await waitFor(() => expect(loadDraft(id)?.generationInput).toEqual(expected));
  expect(requestLessonPlan).toHaveBeenCalledWith(expected, expect.any(Function));
  first.unmount();
  mount();
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(lessonDisplayTitle(lesson)) }));
  fireEvent.click(await screen.findByRole('button', { name: 'Перегенерировать' }));
  fireEvent.click(screen.getByRole('button', { name: 'Обновить ход урока' }));
  await waitFor(() => expect(requestLessonPlan).toHaveBeenCalledTimes(2));
  expect(vi.mocked(requestLessonPlan).mock.calls[1]?.[0]).toEqual({ ...expected, basePlan: expect.objectContaining({ title: lesson.lessonTopic }), regenerate: {} });
  fireEvent.click(screen.getByRole('combobox', { name: 'Тип урока' }));
  fireEvent.click(await screen.findByRole('option', { name: 'Закрепление и применение' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Адаптировать' }));
  await waitFor(() => expect(requestLessonPlan).toHaveBeenCalledTimes(3));
  expect(vi.mocked(requestLessonPlan).mock.calls[2]?.[0]).toMatchObject({ model: 'GigaChat/GigaChat-4-708B-A41', lessonType: 'Закрепление и применение' });
});
