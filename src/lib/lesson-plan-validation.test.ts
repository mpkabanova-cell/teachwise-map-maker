import { expect, it } from 'vitest';
import { lessons, type Lesson } from './lesson-data';
import { stageSpecFor, validateLessonPlan, type Plan } from './lesson-plan';

function validPlan(lesson: Lesson): Plan {
  const schema = stageSpecFor(lesson.lessonType, 45)!;
  return {
    lesson: {
      number: lesson.lessonNumber, title: lesson.lessonTopic, subject: lesson.subject, grade: lesson.grade,
      section: lesson.unitTopic, lessonType: lesson.lessonType, durationMinutes: 45, quarter: lesson.quarter, week: lesson.week,
    },
    goal: { content: `## Цель урока\n${lesson.goal}` },
    objectives: { content: '## Задачи урока\n1. Применить изученный способ.' },
    plannedResults: { title: '## Планируемые результаты', table: '| Группа результатов | Содержание |\n|---|---|\n| Предметные | Выполняют задание по теме. |' },
    keyConcepts: { title: '## Понятия урока', table: `| Основные понятия | Новые понятия |\n|---|---|\n| ${lesson.keyConcepts.join('; ') || '—'} | ${lesson.newConcepts.join('; ') || '—'} |` },
    prerequisites: { title: '## Опорные знания и умения', content: '1. Выполняют необходимые изученные действия.' },
    lessonStages: schema.names.map((name, i) => ({
      id: `stage-${i + 1}`, durationMinutes: schema.minutes[i]!,
      content: `### ${i + 1}. ${name}\n**Цель этапа:** Достичь учебной задачи.\n**Деятельность учителя**\nПредложите конкретное задание и организуйте проверку.\n**Деятельность учащихся**\nВыполняют задание и объясняют решение.\n**Результат этапа:** Сформулирован и проверен ответ.\n**Материалы:**\nРабочий лист.`,
    })),
    lessonContent: { title: '## Содержание урока', content: 'Содержание распределено по этапам урока.' },
    homework: { content: '' },
  };
}

it('accepts a compact plan with a result and materials in every stage', () => {
  expect(validateLessonPlan(validPlan(lessons[0]!), lessons[0]!, false, 45)).toEqual([]);
});

it('rejects a stage without its observable result', () => {
  const plan = validPlan(lessons[0]!);
  plan.lessonStages[0]!.content = plan.lessonStages[0]!.content.replace('**Результат этапа:** Сформулирован и проверен ответ.\n', '');
  expect(validateLessonPlan(plan, lessons[0]!, false, 45)).toContain('Нет проверяемого результата этапа 1');
});

it('rejects the obsolete eight-stage structure', () => {
  const plan = validPlan(lessons[0]!);
  plan.lessonStages = Array.from({ length: 8 }, (_, i) => ({ ...plan.lessonStages[0]!, id: `stage-${i + 1}` }));
  expect(validateLessonPlan(plan, lessons[0]!, false, 45)).toContain('Неверное число этапов');
});
