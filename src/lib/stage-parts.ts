/** Shared Markdown stage fields for the editor and technological card. */
export function stageParts(content: string) {
  const parts = content.split(/\*\*(Цель этапа|Деятельность учителя|Деятельность учащихся|Материалы|Результат этапа):?\*\*:?/i);
  const get = (label: string) => {
    const i = parts.findIndex(p => p.toLocaleLowerCase('ru') === label.toLocaleLowerCase('ru'));
    return i < 0 ? '' : (parts[i + 1] ?? '').trim();
  };
  return { title: parts[0]?.match(/^\s*###\s*(.+?)(?:\n|$)/)?.[1] ?? '', goal: get('Цель этапа'), teacher: get('Деятельность учителя'), students: get('Деятельность учащихся'), materials: get('Материалы'), result: get('Результат этапа') };
}