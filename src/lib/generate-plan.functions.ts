import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';

export const generateLessonPlan = createServerFn({method:'POST'})
  .inputValidator((data: unknown) => z.object({lessonNumber:z.number().int().min(1).max(170), subject:z.string().default('Математика'), grade:z.string().default('6 класс')}).parse(data))
  .handler(async ({data}) => {
    const {generatePlan} = await import('./generate-plan.server');
    return generatePlan(data.lessonNumber, data.subject, data.grade);
  });

export const generateFreeLessonPlan = createServerFn({method:'POST'})
  .inputValidator((data: unknown) => z.object({subject:z.string().trim().min(1).max(80), grade:z.string().trim().min(1).max(40), topic:z.string().trim().min(3).max(300), lessonType:z.string().max(80).optional(), goal:z.string().trim().max(1000).optional(), notes:z.string().trim().max(3000).optional()}).parse(data))
  .handler(async ({data}) => {
    const {generateFreePlan} = await import('./generate-plan.server');
    return generateFreePlan(data);
  });
