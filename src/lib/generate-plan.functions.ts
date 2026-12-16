import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { LESSON_DURATIONS } from './lesson-plan';
import { GENERATION_MODEL_IDS } from './generation-models';

export const generateLessonPlan = createServerFn({method:'POST'})
  .inputValidator((data: unknown) => z.object({lessonNumber:z.number().int().min(1).max(400), subject:z.string().default('Математика'), grade:z.string().default('6 класс'), notes:z.string().trim().max(2000).optional(), model:z.enum(GENERATION_MODEL_IDS), durationMinutes:z.number().int().refine(v => (LESSON_DURATIONS as readonly number[]).includes(v)).optional()}).parse(data))
  .handler(async ({data}) => {
    const {generatePlan} = await import('./generate-plan.server');
    return generatePlan(data.lessonNumber, data.subject, data.grade, data.durationMinutes, data.notes, data.model);
  });

export const generateFreeLessonPlan = createServerFn({method:'POST'})
  .inputValidator((data: unknown) => z.object({subject:z.string().trim().min(1).max(80), grade:z.string().trim().min(1).max(40), topic:z.string().trim().min(3).max(300), lessonType:z.string().max(80).optional(), goal:z.string().trim().max(1000).optional(), notes:z.string().trim().max(3000).optional(), model:z.enum(GENERATION_MODEL_IDS), durationMinutes:z.number().int().refine(v => (LESSON_DURATIONS as readonly number[]).includes(v)).optional()}).parse(data))
  .handler(async ({data}) => {
    const {generateFreePlan} = await import('./generate-plan.server');
    return generateFreePlan(data);
  });
