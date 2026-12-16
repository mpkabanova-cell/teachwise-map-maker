import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { generationStreamResponse } from '@/lib/generation-stream.server';
import type { GenerationInput, ModelExchange } from '@/lib/generation-api';
import { LESSON_DURATIONS } from '@/lib/lesson-plan';
import { GENERATION_MODEL_IDS } from '@/lib/generation-models';
import { planJsonSchema } from '@/lib/plan-contract';

const duration = z.number().int().refine(v => (LESSON_DURATIONS as readonly number[]).includes(v)).optional();
const regenerate = z.object({ request: z.string().trim().max(2000).optional() }).optional();
const referenceInput = z.object({
  subject: z.string().trim().min(1).max(80),
  grade: z.string().trim().min(1).max(40),
  lessonNumber: z.number().int().min(1).max(170),
  lessonType: z.string().max(80).optional(),
  basePlan: planJsonSchema.optional(),
  regenerate,
  attachmentText: z.string().trim().max(60000).optional(),
  notes: z.string().trim().max(2000).optional(),
  durationMinutes: duration,
  model: z.enum(GENERATION_MODEL_IDS),
});
const freeInput = z.object({
  subject: z.string().trim().min(1).max(80),
  grade: z.string().trim().min(1).max(40),
  topic: z.string().trim().min(3).max(300),
  basePlan: planJsonSchema.optional(),
  regenerate,
  attachmentText: z.string().trim().max(60000).optional(),
  lessonType: z.string().max(80).optional(),
  goal: z.string().trim().max(1000).optional(),
  notes: z.string().trim().max(3000).optional(),
  durationMinutes: duration,
  model: z.enum(GENERATION_MODEL_IDS),
});

export const Route = createFileRoute('/api/lesson-plan')({
  server: { handlers: {
    POST: async ({ request }) => {
      let input: GenerationInput;
      try { input = z.union([referenceInput, freeInput]).parse(await request.json()); }
      catch { return Response.json({ error: 'Проверьте параметры урока' }, { status: 400 }); }
      // The prototype shows the exact model request and answer; keys never enter the trace.
      const trace: ModelExchange[] = [];
      return generationStreamResponse(async () => {
        const { generatePlan, generateFreePlan } = await import('@/lib/generate-plan.server');
        return 'lessonNumber' in input
          ? generatePlan(input.lessonNumber, input.subject, input.grade, input.durationMinutes, input.notes, input.model, { lessonType: input.lessonType, basePlan: input.basePlan, attachmentText: input.attachmentText, regenerate: input.regenerate }, trace)
          : generateFreePlan(input, trace);
      }, undefined, trace);
    },
  } },
});
