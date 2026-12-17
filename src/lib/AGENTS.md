# src/lib: generation rules

- Send the current-prompt user message as the spec's text template (lesson-request.server.ts), service extras under their own label; the system prompt stays one for all cases.
- Call every model the same way: Cloud.ru Foundation Models chat completions (directly with CLOUD_RU_API_KEY, else through the linked connection), `model` = the teacher's choice, temperature 0.5, presence_penalty 0, top_p 0.95; never substitute another model on failure.
- Name the arrays `keyConcepts` and `newConcepts` (spec of 15.12; the editor field stays `concepts`) and keep them as separate required arrays in the model and service contracts; map them to separate editor fields, UI sections and exports, while preserving them during stage-only regeneration.
- Regenerate «Ход урока» with `regenerate` + `basePlan`: the model returns only `stages`, merged with the teacher's other blocks before the usual validation.
- Open the teacher request form before regeneration; send its optional trimmed text in `regenerate.request`, keep it on failure, and clear it only on success to prevent losing a retry request.
- Collect model exchanges in the gateway `trace` and return them in the final stream frame; model-trace.ts keeps them per lesson (few persisted, they are large) for the «Обмен с моделью» drawer.
- Hide empty «Новые понятия» and empty stage «Материалы» on the page and in exports; keep Markdown tables as editable tables (Word included).
- Run the lesson assistant (assistant-contract.ts, lesson-assistant.server.ts, /api/lesson-assistant) with the uploaded prompt verbatim plus a short service note: the whole current plan JSON with stage ids goes in, `{answer, plan|null}` comes back by json_schema; the client rewrites only fields that differ from the sent plan (assistant-plan.ts), so unchanged text stays byte-identical.
- Assistant models are fixed by its spec (ASSISTANT_MODELS: main, then fallback on failure); the teacher's generation model does not apply there.
- Highlight assistant changes with range painting keyed by `data-field` (change-highlights.ts), never by markup inside plan fields; the editor would save it.
