/** Lesson types as named in the «Создание урока» mockup, mapped onto the methodology stage schemas (stagesByType keys). */
export const LESSON_TYPE_OPTIONS: { label: string; key: string | undefined }[] = [
  { label: 'Мотивация и организация', key: undefined },
  { label: 'Изучение нового', key: 'урок открытия нового знания' },
  { label: 'Закрепление и применение', key: 'урок закрепления знаний' },
  { label: 'Систематизация и обобщение', key: 'урок систематизации и обобщения' },
  { label: 'Контроль и оценивание', key: 'урок контроля' },
  { label: 'Анализ и корректировка', key: 'урок коррекции знаний' },
];

const EXTRA: Record<string, string> = { 'урок применения знаний': 'Закрепление и применение' };

export function lessonTypeLabel(type: string | undefined): string {
  if (!type) return '';
  const found = LESSON_TYPE_OPTIONS.find(o => o.key === type)?.label ?? EXTRA[type] ?? LESSON_TYPE_OPTIONS.find(o => o.label === type)?.label;
  return found ?? type.charAt(0).toUpperCase() + type.slice(1);
}
export function lessonTypeKey(label: string): string | undefined {
  return LESSON_TYPE_OPTIONS.find(o => o.label === label)?.key;
}
