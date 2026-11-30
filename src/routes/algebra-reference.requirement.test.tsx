// @vitest-environment jsdom
import { createElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Route } from './index';
import { generateLessonPlan } from '@/lib/generate-plan.functions';

vi.mock('@/lib/generate-plan.functions', () => ({ generateLessonPlan: vi.fn(() => new Promise(() => {})) }));
vi.mock('@/components/rich-editor', () => ({ FormatToolbar: () => null }));
vi.mock('@/components/ui/sonner', () => ({ Toaster: () => null }));
vi.mock('@/components/ui/select', () => ({
  Select: ({ children, value, onValueChange }: { children: ReactNode; value: string; onValueChange: (v: string) => void }) => <select value={value} onChange={e => onValueChange(e.target.value)}>{children}</select>,
  SelectTrigger: () => null, SelectValue: () => null,
  SelectContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  SelectItem: ({ children, value }: { children: ReactNode; value: string }) => <option value={value}>{children}</option>,
}));
vi.mock('@/components/ui/popover', () => ({
  Popover: ({ children }: { children: ReactNode }) => <>{children}</>,
  PopoverTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
  PopoverContent: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock('@/components/ui/command', () => {
  const Wrap = ({ children }: { children: ReactNode }) => <div>{children}</div>;
  return { Command: Wrap, CommandList: Wrap, CommandGroup: Wrap, CommandInput: () => null, CommandEmpty: () => null,
    CommandItem: ({ children, onSelect }: { children: ReactNode; onSelect: () => void }) => <button onClick={onSelect}>{children}</button> };
});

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
      fireEvent.change(subject, { target: { value: 'Алгебра' } });
      fireEvent.change(classSelect, { target: { value: `${grade} класс` } });
      const last = screen.getByText(`Итоговая контрольная работа «Курс алгебры ${grade} класса». Часть 2`, { exact: true });
      expect(screen.getAllByText('102', { exact: true }).length).toBeGreaterThan(0);
      fireEvent.click(last);
      fireEvent.click(screen.getByRole('button', { name: 'Сформировать план урока' }));
      await waitFor(() => expect(generateLessonPlan).toHaveBeenCalledWith({ data: { subject: 'Алгебра', grade: `${grade} класс`, lessonNumber: 102 } }));
    });
  }
});