# src/lib: generation rules

- Send the current-prompt user message as the spec's text template (lesson-request.server.ts), service extras under their own label; the system prompt stays one for all cases.
- Fall back to GigaChat-3-Pro through the Cloud.ru connector gateway inside createLessonGateway when the main model fails; callers never pick a model.
- Name the arrays `keyConcepts` and `newConcepts` (spec of 15.12; the editor field stays `concepts`) and keep them as separate required arrays in the model and service contracts; map them to separate editor fields, UI sections and exports, while preserving them during stage-only regeneration.
- Regenerate «Ход урока» with `regenerate` + `basePlan`: the model returns only `stages`, merged with the teacher's other blocks before the usual validation; the old prompt version repeats full generation.
- Open the teacher request form before regeneration; send its optional trimmed text in `regenerate.request` (legacy: notes), keep it on failure, and clear it only on success to prevent losing a retry request.
- Collect model exchanges in the gateway `trace` and return them in the final stream frame; model-trace.ts keeps them per lesson (few persisted, they are large) for the «Обмен с моделью» drawer.
- Hide empty «Новые понятия» and empty stage «Материалы» on the page and in exports; keep Markdown tables as editable tables (Word included).
