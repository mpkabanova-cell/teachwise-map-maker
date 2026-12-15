import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

const input = z.object({ image: z.string().max(8_000_000).regex(/^data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/=]+$/) });

/** Recognises the text of an attached photo or scan; documents are read in the browser. */
export const Route = createFileRoute('/api/attachment-text')({
  server: { handlers: {
    POST: async ({ request }) => {
      let image: string;
      try { image = input.parse(await request.json()).image; }
      catch { return Response.json({ error: 'Проверьте файл' }, { status: 400 }); }
      const apiKey = process.env['PENROUTER_API_KEY'];
      if (!apiKey) return Response.json({ error: 'Сервис временно недоступен' }, { status: 503 });
      try {
        const { createLessonGateway } = await import('@/lib/lesson-gateway.server');
        const text = await createLessonGateway(apiKey).readImage(image);
        return Response.json({ text });
      } catch (error) {
        console.error('Attachment recognition failed', String(error));
        return Response.json({ error: 'Не удалось прочитать файл' }, { status: 422 });
      }
    },
  } },
});
