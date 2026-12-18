// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { Packer } from 'docx';
import { strFromU8, unzipSync } from 'fflate';
import { buildPlanDocument } from './plan-docx';
import { DEFAULT_LABELS, DEFAULT_MATERIALS, type EditorPlan } from './plan-model';

const plan = (): EditorPlan => ({
  version: 1, id: 'lesson-1', lessonNumber: 1,
  header: { title: 'Дроби & сравнение', subject: 'Математика', grade: '6 класс', lessonType: 'Изучение нового', durationMinutes: 45, goal: '<p>Цель учителя <span data-tex="\\frac{1}{2}"></span></p><p>Вторая строка цели</p>' },
  labels: { ...DEFAULT_LABELS }, materials: DEFAULT_MATERIALS.map(m => ({ ...m })),
  concepts: '<ul><li>Дробь</li></ul>', newConcepts: '<p>Сравнение дробей</p>',
  objectives: '<ul><li>Сравнить</li></ul>', results: [{ id: 'r', label: 'Предметные', content: '<p>Умеют сравнивать</p>' }],
  stages: [{ id: 's', title: 'Проверка', minutes: 45, goal: '<p>Цель этапа учителя</p>',
    scenario: '<p>Первый абзац</p><p><strong>Второй абзац</strong></p><table><thead><tr><th>Задание</th><th>Ответ</th></tr></thead><tbody><tr><td><p>Сравните</p><ol><li>Первый пример</li><li>Второй пример</li></ol></td><td><span data-tex="\\frac{3}{4}"></span></td></tr></tbody></table><p>После таблицы</p>',
    students: '<p>Обсуждают в парах</p>', result: '<p>Сравнили дроби</p>', materials: '<p>Карточка учителя</p>' }],
  homework: '<p>Домашняя правка учителя</p>', content: '<p>Дополнительные задания</p>',
});

async function xml(p: EditorPlan, free = false) {
  const files = unzipSync(new Uint8Array(await Packer.toBuffer(buildPlanDocument(p, { free }))));
  return new DOMParser().parseFromString(strFromU8(files['word/document.xml']!), 'application/xml');
}
const paragraphs = (doc: globalThis.Document) => [...doc.getElementsByTagName('w:p')].map(p => [...p.getElementsByTagName('w:t')].map(t => t.textContent).join(''));

it('Word uses the current screen content and order, not old material cards or result headings', async () => {
  const doc = await xml(plan());
  const lines = paragraphs(doc);
  const ordered = ['Математика 6А', 'Дроби & сравнение', 'Изучение нового · 45 минут', 'Цель урока — Цель учителя ', 'Вторая строка цели', 'Материалы к уроку', '☑ Презентация', '☑ Интерактивные задания', '☑ Рабочий лист', '☐ Мотивирующее задание', 'Задачи, результаты и основные понятия', 'Ключевые понятия', 'Дробь', 'Новые понятия', 'Сравнение дробей', 'Планируемые результаты', 'Умеют сравнивать', 'Задачи урока', 'Сравнить', 'Ход урока · 45 минут', '45 мин', 'Этап 1. Проверка', 'Цель этапа: Цель этапа учителя', 'Действия учителя', 'Первый абзац', 'Второй абзац', 'После таблицы', 'Действия учеников', 'Обсуждают в парах', 'Результат этапа', 'Сравнили дроби', 'Материалы', 'Карточка учителя', 'Домашнее задание', 'Домашняя правка учителя', 'Задания и ответы', 'Дополнительные задания'];
  let previous = -1;
  for (const line of ordered) { const index = lines.indexOf(line); expect(index, line).toBeGreaterThan(previous); previous = index; }
  expect(lines).not.toContain('Предметные');
  expect(lines.join('\n')).not.toMatch(/Создать ещё|Классная работа|Домашние задания|Учителю и классу/);
});

it('keeps paragraphs, lists and tables editable and exports formulas as Word equations', async () => {
  const doc = await xml(plan());
  expect(doc.getElementsByTagName('parsererror').length).toBe(0);
  expect(doc.getElementsByTagName('m:f').length).toBe(2);
  const tables = [...doc.getElementsByTagName('w:tbl')];
  expect(tables.length).toBe(3);
  const taskTable = tables.find(t => !t.getElementsByTagName('w:tbl').length && t.textContent?.includes('Задание'))!;
  expect(taskTable.getElementsByTagName('w:tc').length).toBe(4);
  expect(taskTable.getElementsByTagName('w:numPr').length).toBe(2);
  expect(paragraphs(doc)).toEqual(expect.arrayContaining(['Первый пример', 'Второй пример', 'После таблицы']));
});

it('omits empty new concepts and materials, including formula-only fields correctly', async () => {
  const p = plan(); p.newConcepts = ''; p.stages[0]!.materials = '<p>—</p>';
  let lines = paragraphs(await xml(p));
  expect(lines).not.toContain('Новые понятия'); expect(lines).not.toContain('Материалы');
  p.newConcepts = '<span data-tex="x^2"></span>'; p.stages[0]!.materials = '<span data-tex="x"></span>';
  lines = paragraphs(await xml(p));
  expect(lines).toContain('Новые понятия'); expect(lines).toContain('Материалы');
});

it('places the goal inside the tasks block for a free lesson as on screen', async () => {
  const lines = paragraphs(await xml(plan(), true));
  expect(lines).not.toContain('Математика 6А');
  expect(lines.some(l => l.startsWith('Цель урока —'))).toBe(false);
  expect(lines.indexOf('Цель урока')).toBeGreaterThan(lines.indexOf('Цель, задачи, результаты и основные понятия'));
  expect(lines.indexOf('Цель учителя ')).toBeGreaterThan(lines.indexOf('Цель урока'));
});