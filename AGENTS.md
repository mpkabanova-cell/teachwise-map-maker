<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting published git history.
<!-- LOVABLE:END -->

- Keep each connected subject/grade reference as generated JSON from the uploaded spreadsheet, preserving source lesson types alongside normalized stage types; this prevents rereading Excel for each request.
- Resolve lessons, context, validation, display titles and draft IDs by subject, grade and lesson number; this prevents same-number lessons from different courses colliding while retaining legacy sixth-grade draft IDs.
- Namespace algebra digest numeric storage keys by grade using grade × 1000 + lesson number and retain legacy mathematics keys; this isolates course histories without changing the existing digest schema.
- Keep the full approved methodology prompt and AI request in server-only modules; this protects the prompt/key and lets server-side validation reject malformed plans.
- Use the same-origin streaming TanStack Start route for lesson generation and regeneration; heartbeat frames keep long validations connected while only complete server-validated plans reach teachers.
- Rank lessons from the configurable academic calendar without filtering any lesson out; teachers retain access to the complete syllabus.
- Count actual Monday–Friday teaching dates outside inclusive vacation ranges, with the first-grade break scoped to grade 1; this keeps partial holiday weeks and subject lesson load accurate.
- Use the server-held PENROUTER_API_KEY with OpenRouter GPT-5.6 Luna (openai/gpt-5.6-luna) for streamed one-shot lesson generation and reject any plan whose stage durations do not total exactly 45 minutes; this protects the key and prevents invalid plans from reaching teachers.
- Derive control-work display titles from the reference section without changing lessonTopic; this preserves exact source matching while making titles meaningful in the UI and downloads.
- Pass the full passed-lesson list, forbidden future concepts, series position and digests of earlier series plans (stored server-only in lesson_plan_digests) to generation, and reject plans failing the context checks; this prevents repeated tasks and knowledge from later lessons.
- Build the technological lesson card (form 1 of the uploaded «Положение о ТКУ») client-side from the already validated plan, without a second AI request, and export it as a Word-compatible HTML .doc with MathML formulas; this keeps the card consistent with the checked plan and costs no extra generation.
- Keep the editable plan as the versioned EditorPlan model (plan-model.ts, restricted HTML with <span data-tex> formulas), converting legacy Markdown Plans on open; Markdown, JSON and Word exports all read this one model so they always reflect the teacher's latest edits.
- Validate teacher drafts with validateDraft (minutes total, titles) instead of the reference-matching generation checks; manual wording changes must not be rejected.
- Build the plan .docx client-side with the docx package and parseLatex→OMML; formulas stay editable Word equations.
- Export each stage as an indivisible lead row followed by independently flowing paragraph rows, with a document-wide list allocator; this avoids blank pages and cross-list numbering.
- Put all generated teaching tasks and student actions in stage scenarios and distribute unique legacy supplements on conversion; this keeps the editable document free of a repeated task appendix.
- Flush all mounted editable fields into the current model before exports and persist pending drafts on pagehide; this preserves active edits independently of autosave timing.
- Parse stage Markdown through stage-parts and retain teacher scenario, student actions, materials and result as separate editor fields; render both views and exports from those current fields so mode switches preserve edits.
- Stages carry no "Результат этапа" block in generation, editor, card or exports; outcomes live only in the lesson-level planned results, per the user's methodology.
- Use free mode (generateFreeLessonPlan, source_mode "free") when no reference exists for the subject/grade; it validates structure against stagesByType with a pseudo lesson and stores freeInput on the EditorPlan so stage regeneration reuses it.
- LESSON_PLAN_SYSTEM_PROMPT mirrors the uploaded «Промпты_план_урока_1.docx», so homework is written inside the final stage's teacher activity and homework.content stays empty; the separate homework block shows only for older plans that have it.
- Take colors, Onest typography, radii and spacing from the Figma «СберУм АП» design tokens (--ds-* in src/styles.css, mapped onto shadcn tokens); this keeps the UI matching the approved mockup without invented styles.
- Show mockup features the service lacks (materials creation, lesson recording upload, AI assistant) as disabled controls marked «Скоро»; the user chose to keep the mockup layout without fake functionality.
