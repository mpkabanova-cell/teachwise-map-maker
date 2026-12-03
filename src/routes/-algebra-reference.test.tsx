// @vitest-environment jsdom
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Route } from './index';
import { generateLessonPlan } from '@/lib/generate-plan.functions';

vi.mock('@/lib/generate-plan.functions', () => ({ generateLessonPlan: vi.fn(() => new Promise(() => {})) }));
// Browser APIs used by the real selection controls, absent from jsdom.

globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
HTMLElement.prototype.scrollIntoView = () => {};
HTMLElement.prototype.hasPointerCapture = () => false;
HTMLElement.prototype.setPointerCapture = () => {};
HTMLElement.prototype.releasePointerCapture = () => {};

afterEach(() => { cleanup(); localStorage.clear(); vi.clearAllMocks(); });

describe('Учитель может выбрать урок алгебры для 7–9 классов и сформировать план', () => {
  for (const grade of [7, 8, 9]) {
    it(`Учитель выбирает алгебру ${grade} класса, видит 102 урока и отправляет выбранный урок своего класса`, async () => {
      const Component = Route.options.component;
      if (!Component) throw new Error('Страница не определена');
      render(createElement(Component));
      const selectors = screen.getAllByRole('combobox');
      const subject = selectors[0]; const classSelect = selectors[1];
      if (!subject || !classSelect) throw new Error('Нет выбора предмета и класса');
      fireEvent.keyDown(subject, { key: 'Enter' });
      fireEvent.click(await screen.findByRole('option', { name: 'Алгебра' }));
      fireEvent.keyDown(classSelect, { key: 'Enter' });
      fireEvent.click(await screen.findByRole('option', { name: `${grade} класс` }));
      const topic = screen.getAllByRole('combobox')[2];
      if (!topic) throw new Error('Нет выбора темы');
      fireEvent.click(topic);
      const last = screen.getByText(`Итоговая контрольная работа «Курс алгебры ${grade} класса». Часть 2`, { exact: true });
      expect(screen.getAllByText('102', { exact: true }).length).toBeGreaterThan(0);
      fireEvent.click(last);
      fireEvent.click(screen.getByRole('button', { name: 'Сформировать план урока' }));
      await waitFor(() => expect(generateLessonPlan).toHaveBeenCalledWith({ data: { subject: 'Алгебра', grade: `${grade} класс`, lessonNumber: 102 } }));
    });
  }
});