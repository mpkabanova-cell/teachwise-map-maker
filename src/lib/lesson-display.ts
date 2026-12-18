/** Shared visible copy: the lesson page and Word export must not diverge. */
export const MATERIAL_CHOICES = [
  { title: 'Презентация', checked: true },
  { title: 'Интерактивные задания', checked: true },
  { title: 'Рабочий лист', checked: true },
  { title: 'Мотивирующее задание', checked: false },
] as const;

export const tasksTitle = (withGoal: boolean) => withGoal
  ? 'Цель, задачи, результаты и основные понятия'
  : 'Задачи, результаты и основные понятия';