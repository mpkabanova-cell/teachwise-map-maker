/** Selectable generation prompts: «Версия 07.12» is current, «Старая версия» is the earlier uploaded prompt. */
export const PROMPT_VERSIONS = [{ value: 'v0712', label: 'Версия 07.12' }, { value: 'old', label: 'Старая версия' }] as const;
export type PromptVersion = typeof PROMPT_VERSIONS[number]['value'];
