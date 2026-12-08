/** The seventh methodology type: its stages are composed from two or more component types. */
export const COMBINED_LESSON_TYPE = 'Комбинированный урок';

/** Lesson types as named in the «Создание урока» mockup, mapped onto the compact methodology schemas. */
export const LESSON_TYPE_OPTIONS: { label: string; key: string | undefined }[] = [
  { label: 'Мотивация и организация', key: 'Мотивация и организация учебной деятельности' },
  { label: 'Изучение нового', key: 'Изучение и освоение нового' },
  { label: 'Закрепление и применение', key: 'Закрепление и применение' },
  { label: 'Систематизация и обобщение', key: 'Систематизация и обобщение' },
  { label: 'Контроль и оценивание', key: 'Контроль и оценивание результатов' },
  { label: 'Анализ и корректировка', key: 'Анализ результатов и корректировка' },
  { label: 'Комбинированный', key: COMBINED_LESSON_TYPE },
];

const LEGACY: Record<string, string> = {
  'урок открытия нового знания': 'Изучение нового',
  'урок закрепления знаний': 'Закрепление и применение',
  'урок применения знаний': 'Закрепление и применение',
  'урок систематизации и обобщения': 'Систематизация и обобщение',
  'урок систематизации и обобщения знаний': 'Систематизация и обобщение',
  'урок контроля': 'Контроль и оценивание',
  'урок коррекции знаний': 'Анализ и корректировка',
};

export function lessonTypeLabel(type: string | undefined): string {
  if (!type) return '';
  const found = LESSON_TYPE_OPTIONS.find(o => o.key === type)?.label ?? LEGACY[type] ?? LESSON_TYPE_OPTIONS.find(o => o.label === type)?.label;
  return found ?? type.charAt(0).toUpperCase() + type.slice(1);
}
export function lessonTypeKey(label: string): string | undefined {
  return LESSON_TYPE_OPTIONS.find(o => o.label === label)?.key;
}
