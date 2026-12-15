import type { Plan } from './lesson-plan';

/** Keeps long generation requests active without exposing provider details or partial invalid plans. */
export function generationStreamResponse(task: () => Promise<Plan>, heartbeatMs = 10_000, trace?: unknown[]): Response {
  const encoder = new TextEncoder();
  let active = true;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (text: string) => { if (active) controller.enqueue(encoder.encode(text)); };
      send(': connected\n\n');
      heartbeat = setInterval(() => send(': waiting\n\n'), heartbeatMs);
      void task().then(plan => {
        send(`data: ${JSON.stringify({ plan, ...(trace ? { trace } : {}) })}\n\n`);
      }).catch((error: unknown) => {
        console.error('Lesson generation failed', String(error));
        send(`data: ${JSON.stringify({ error: 'Не удалось сформировать план. Попробуйте ещё раз.', ...(trace ? { trace } : {}) })}\n\n`);
      }).finally(() => {
        if (heartbeat) clearInterval(heartbeat);
        if (active) {
          active = false;
          controller.close();
        }
      });
    },
    cancel() {
      active = false;
      if (heartbeat) clearInterval(heartbeat);
    },
  });
  return new Response(stream, { headers: {
    'Content-Type': 'application/x-ndjson; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    'X-Accel-Buffering': 'no',
  } });
}
