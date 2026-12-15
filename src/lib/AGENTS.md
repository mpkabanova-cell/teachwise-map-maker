# src/lib: generation rules

- Send the current-prompt user message as the spec's text template (lesson-request.server.ts), service extras under their own label; the system prompt stays one for all cases.
- Fall back to GigaChat-3-Pro through the Cloud.ru connector gateway inside createLessonGateway when the main model fails; callers never pick a model.
- Regenerate «Ход урока» with `regenerate` + `basePlan`: the model returns only `stages`, merged with the teacher's other blocks before the usual validation; the old prompt version repeats full generation.
