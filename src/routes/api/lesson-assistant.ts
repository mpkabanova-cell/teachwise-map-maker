import { createFileRoute } from '@tanstack/react-router';
import { assistantInputSchema, type AssistantInput } from '@/lib/assistant-contract';
import type { ModelExchange } from '@/lib/generation-api';
import { generationStreamResponse } from '@/lib/generation-stream.server';

export const Route = createFileRoute('/api/lesson-assistant')({
  server: { handlers: {
    POST: async ({ request }) => {
      let input: AssistantInput;
      try { input = assistantInputSchema.parse(await request.json()); }
      catch { return Response.json({ error: 'Проверьте запрос к помощнику' }, { status: 400 }); }
      // The prototype shows the exact model request and answer; keys never enter the trace.
      const trace: ModelExchange[] = [];
      return generationStreamResponse(async () => {
        const { askLessonAssistant } = await import('@/lib/lesson-assistant.server');
        return askLessonAssistant(input, trace);
      }, undefined, trace, { key: 'assistant', error: 'Помощник не смог ответить. Попробуйте ещё раз.' });
    },
  } },
});
