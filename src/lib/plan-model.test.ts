import { describe, expect, it } from 'vitest';
import { planToEditor, totalMinutes, validateDraft } from './plan-model';
import { parseLatex } from './latex-omml';
import { getLessons, lessonDisplayTitle } from './lesson-data';
const lessons = getLessons('Математика', '6 класс');
import { validateScenario } from './scenario-rules.server';
import type { Plan } from './lesson-plan';

const legacy: Plan = {
  lesson: { number: 1, title: 'Т', subject: 'Математика', grade: '6 класс', section: 'С', lessonType: 'урок открытия нового знания', durationMinutes: 45, quarter: 1, week: 1 },
  goal: { content: '## Цель урока\nЦель' }, objectives: { content: '- задача' },
  plannedResults: { title: '', table: '| Вид | Результат |\n|---|---|\n| Предметные | умеют складывать \\(2\\frac{1}{3}\\) |' },
  keyConcepts: { title: '', table: '| Основные понятия | Новые понятия |\n|---|---|\n| дробь | смешанное число |' },
  prerequisites: { title: '', content: 'опора' },
  lessonStages: [30, 15].map((m, i) => ({ id: `s${i}`, durationMinutes: m, content: `### ${i + 1}. Этап\n**Цель этапа:** цель ${i}\n**Деятельность учителя**\nПишет \\(\\frac{3}{4}\\)\n**Деятельность учащихся**\nРешают\n**Результат этапа:** готово` })),
  lessonContent: { title: '', content: 'Пример \\(1\\frac{1}{2}\\)' }, homework: { content: '№ 1' },
};

describe('план в редакторе', () => {
  it('урок длится ровно 45 минут: при 45 ошибок нет', () => {
    const p = planToEditor(legacy);
    expect(totalMinutes(p)).toBe(45);
    expect(validateDraft(p)).toEqual([]);
  });
  it('при сумме этапов не 45 минут черновик помечается ошибкой', () => {
    const p = planToEditor(legacy);
    p.stages[0]!.minutes = 31;
    expect(validateDraft(p)[0]).toContain('46');
  });
  it('старый план переводится с сохранением формул и целей этапов', () => {
    const p = planToEditor(legacy);
    expect(p.stages[0]!.goal).toContain('цель 0');
    expect(p.stages[0]!.scenario).toContain('data-tex="\\frac{3}{4}"');
    expect(p.stages.some(s => s.scenario.includes('data-tex="1\\frac{1}{2}"'))).toBe(true);
    expect(p.content).toBe('');
    expect(p.concepts).toContain('дробь');
    expect(p.concepts).not.toContain('смешанное число');
    expect(p.newConcepts).toContain('смешанное число');
    expect(p.newConcepts).not.toContain('>дробь<');
    expect(p.stages[1]!.scenario).toContain('Опорные знания');
  });
  it('смешанное число становится целой частью и вертикальной дробью', () => {
    expect(parseLatex('2\\frac{1}{3}')).toEqual([{ t: 'run', v: '2' }, { t: 'frac', n: [{ t: 'run', v: '1' }], d: [{ t: 'run', v: '3' }] }]);
  });
  it('урок 39 имеет отображаемую тему без изменения справочника', () => {
    const lesson = lessons.find(l => l.lessonNumber === 39);
    if (!lesson) throw new Error('Нет урока 39');
    expect(lessonDisplayTitle(lesson)).toBe('Сложение смешанных чисел');
    expect(lesson.lessonTopic).toBe('Деление с остатком. Сложение смешанных чисел');
  });
  it('урок 39 требует пары с взаимопроверкой и подсказками', () => {
    const p = { ...legacy, lesson: { ...legacy.lesson, number: 39 }, lessonStages: Array.from({ length: 4 }, () => ({ id: '', durationMinutes: 1, content: '' })) };
    expect(validateScenario(p)).toContain('Урок 39: нужны пары, взаимопроверка и подсказки');
    const stage = p.lessonStages[2];
    if (stage) stage.content = 'Работа в парах. Взаимопроверка. Подсказки при ошибках.';
    expect(validateScenario(p)).not.toContain('Урок 39: нужны пары, взаимопроверка и подсказки');
  });
  it('урок 39 отклоняет основной вариант без выделения целой части', () => {
    const p = { ...legacy, lesson: { ...legacy.lesson, number: 39 }, lessonStages: Array.from({ length: 4 }, () => ({ id: '', durationMinutes: 1, content: '' })) };
    expect(validateScenario(p)).toContain('Урок 39: каждый основной вариант должен включать выделение целой части');
    const stage = p.lessonStages[2];
    if (stage) stage.content = '\\(3\\frac{5}{6}+1\\frac{5}{6}\\) и \\(7\\frac{2}{5}+3\\frac{4}{5}\\)';
    expect(validateScenario(p)).not.toContain('Урок 39: каждый основной вариант должен включать выделение целой части');
  });
});
