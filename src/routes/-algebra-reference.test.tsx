// @vitest-environment jsdom
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Route } from './index';
import { requestLessonPlan } from '@/lib/generation-api';

vi.mock('@/lib/generation-api', () => ({ requestLessonPlan: vi.fn(() => new Promise(() => {})) }));
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
HTMLElement.prototype.scrollIntoView = () => {};

afterEach(() => { cleanup(); localStorage.clear(); vi.clearAllMocks(); });

async function openDialog() {
  const Component = Route.options.component;
  if (!Component) throw new Error('Страница не определена');
  render(createElement(Component));
  return screen.findByRole('dialog', { name: 'Создание урока' });
}
async function choose(dialog: HTMLElement, label: string, option: string) {
  fireEvent.click(within(dialog).getByRole('combobox', { name: label }));
  fireEvent.click(await within(dialog).findByRole('option', { name: option }));
}

describe('Учитель может выбрать урок алгебры для 7–9 классов и сформировать план', () => {
  for (const grade of [7, 8, 9]) {
    it(`Учитель выбирает алгебру ${grade} класса, тему из тематического плана и отправляет её на генерацию`, async () => {
      const dialog = await openDialog();
      await choose(dialog, 'Предмет', 'Алгебра');
      await choose(dialog, 'Параллель', String(grade));
      fireEvent.change(within(dialog).getByRole('combobox', { name: 'Тема урока*' }), { target: { value: 'Итоговая контрольная работа «Курс алгебры' } });
      fireEvent.click(await within(dialog).findByRole('option', { name: new RegExp(`Часть 2.*102\\.`) }));
      await choose(dialog, 'Модель', 'openai/gpt-6-luna');
      fireEvent.click(within(dialog).getByRole('button', { name: 'Создать урок' }));
      await waitFor(() => expect(requestLessonPlan).toHaveBeenCalledWith({ subject: 'Алгебра', grade: `${grade} класс`, lessonNumber: 102, durationMinutes: 45, model: 'openai/gpt-6-luna' }, expect.any(Function)));
      expect(await screen.findByText('Генерируем цели, задачи и план урока')).toBeDefined();
    });
  }
  it('Пожелания из дополнительных настроек передаются вместе с уроком справочника', async () => {
    const dialog = await openDialog();
    await choose(dialog, 'Предмет', 'Алгебра');
    await choose(dialog, 'Параллель', '7');
    fireEvent.change(within(dialog).getByRole('combobox', { name: 'Тема урока*' }), { target: { value: 'Итоговая контрольная работа «Курс алгебры' } });
    fireEvent.click(await within(dialog).findByRole('option', { name: new RegExp('Часть 2.*102\\.') }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Показать дополнительные настройки' }));
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Пожелания' }), { target: { value: 'Добавь резервное задание' } });
    await choose(dialog, 'Модель', 'openai/gpt-6-luna');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Создать урок' }));
    await waitFor(() => expect(requestLessonPlan).toHaveBeenCalledWith({ subject: 'Алгебра', grade: '7 класс', lessonNumber: 102, notes: 'Добавь резервное задание', durationMinutes: 45, model: 'openai/gpt-6-luna' }, expect.any(Function)));
  });
});

describe('Создание урока по своей теме', () => {
  it('Для предмета с тематическим планом своя тема требует выбрать, после какого урока её поставить', async () => {
    const dialog = await openDialog();
    await choose(dialog, 'Предмет', 'Алгебра');
    await choose(dialog, 'Параллель', '8');
    fireEvent.change(within(dialog).getByRole('combobox', { name: 'Тема урока*' }), { target: { value: 'Мой новый прекрасный урок' } });
    const createButton = within(dialog).getByRole('button', { name: 'Создать урок' });
    expect((createButton as HTMLButtonElement).disabled).toBe(true);
    await choose(dialog, 'После какого урока', '1. ' + (await import('@/lib/lesson-data')).lessonDisplayTitle((await import('@/lib/lesson-data')).getLessons('Алгебра', '8 класс')[0]!));
    expect((createButton as HTMLButtonElement).disabled).toBe(true);
    await choose(dialog, 'Модель', 'openai/gpt-6-luna');
    expect((createButton as HTMLButtonElement).disabled).toBe(false);
  });
  it('Без тематического плана урок генерируется по теме на выбранную длительность', async () => {
    const dialog = await openDialog();
    await choose(dialog, 'Предмет', 'Биология');
    await choose(dialog, 'Параллель', '9');
    fireEvent.change(within(dialog).getByRole('combobox', { name: 'Тема урока*' }), { target: { value: 'Строение клетки' } });
    await choose(dialog, 'Длительность', '90 минут');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Показать дополнительные настройки' }));
    expect(within(dialog).getByRole('button', { name: 'Скрыть дополнительные настройки' })).toBeDefined();
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Пожелания' }), { target: { value: 'Добавь 3 задания для самостоятельной работы' } });
    await choose(dialog, 'Модель', 'openai/gpt-6-luna');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Создать урок' }));
    await waitFor(() => expect(requestLessonPlan).toHaveBeenCalledWith({ subject: 'Биология', grade: '9 класс', topic: 'Строение клетки', lessonType: 'Изучение и освоение нового', notes: 'Добавь 3 задания для самостоятельной работы', durationMinutes: 90, model: 'openai/gpt-6-luna' }, expect.any(Function)));
  });
});
