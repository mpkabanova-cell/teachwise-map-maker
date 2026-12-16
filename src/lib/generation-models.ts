/** Models the teacher can choose for every lesson-plan generation. */
export const GENERATION_MODEL_IDS = ['openai/gpt-6-luna', 'GigaChat/GigaChat-4-708B-A41'] as const;
export type GenerationModel = typeof GENERATION_MODEL_IDS[number];
export const GENERATION_MODEL_OPTIONS = GENERATION_MODEL_IDS.map(value => ({ value, label: value }));
/** Used only for drafts created before model selection was introduced. */
export const DEFAULT_GENERATION_MODEL: GenerationModel = 'openai/gpt-6-luna';
