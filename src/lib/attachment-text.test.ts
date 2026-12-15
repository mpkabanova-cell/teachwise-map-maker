import { expect, it } from 'vitest';
import { attachmentProblem, docxXmlToText } from './attachment-text';

it('takes only docx, pdf, jpg and png files up to 10 Mb', () => {
  expect(attachmentProblem({ name: 'Конспект.DOCX', size: 1000 })).toBeUndefined();
  expect(attachmentProblem({ name: 'scan.jpeg', size: 10 * 1024 * 1024 })).toBeUndefined();
  expect(attachmentProblem({ name: 'tasks.pdf', size: 10 * 1024 * 1024 + 1 })).toBe('Файл весит больше 10 Мб');
  expect(attachmentProblem({ name: 'notes.txt', size: 10 })).toContain('Формат файла не подходит');
});
it('reads every paragraph and table cell of a Word document body', () => {
  const xml = '<w:body><w:p><w:r><w:t>Задание 1.</w:t></w:r><w:r><w:t xml:space="preserve"> Найдите x &amp; y</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>а</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>б</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body>';
  const text = docxXmlToText(xml);
  expect(text).toContain('Задание 1. Найдите x & y');
  expect(text).toMatch(/а\s+б/);
});
