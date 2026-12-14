<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting published git history.
<!-- LOVABLE:END -->

- Keep each connected subject/grade reference as generated JSON from the uploaded spreadsheet, preserving source lesson types alongside normalized stage types; this prevents rereading Excel for each request.
- Resolve lessons, context, validation, display titles and draft IDs by subject, grade and lesson number; this prevents same-number lessons from different courses colliding while retaining legacy sixth-grade draft IDs.
- Namespace algebra digest numeric storage keys by grade using grade × 1000 + lesson number and retain legacy mathematics keys; this isolates course histories without changing the existing digest schema.
- Keep the full approved methodology prompt and AI request in server-only modules; this protects the prompt/key and lets server-side validation reject malformed plans.
- Use the same-origin streaming TanStack Start route for lesson generation and regeneration; heartbeat frames keep long validations connected while only complete server-validated plans reach teachers.
- Rank lessons by the academic calendar (Mon–Fri teaching dates outside inclusive vacations, grade-1 break only for grade 1) without filtering any out; teachers keep the full syllabus and accurate lesson load.
- Use the server-held PENROUTER_API_KEY with OpenRouter GPT-6 Luna (openai/gpt-6-luna) for streamed one-shot lesson generation and reject any plan whose stage durations do not total exactly the teacher's chosen duration (LESSON_DURATIONS; stage schemas scaled by scaleStageMinutes); this protects the key and prevents invalid plans from reaching teachers.
- Derive control-work display titles from the reference section without changing lessonTopic; this preserves exact source matching while making titles meaningful in the UI and downloads.
- Pass the full passed-lesson list, forbidden future concepts, series position and digests of earlier series plans (stored server-only in lesson_plan_digests) to generation, and reject plans failing the context checks; this prevents repeated tasks and knowledge from later lessons.
- Build the technological lesson card (form 1 of the uploaded «Положение о ТКУ») client-side from the already validated plan, without a second AI request, and export it as a Word-compatible HTML .doc with MathML formulas; this keeps the card consistent with the checked plan and costs no extra generation.
- Keep the editable plan as the versioned EditorPlan model (plan-model.ts, restricted HTML with <span data-tex> formulas), converting legacy Markdown Plans on open; Markdown, JSON and Word exports all read this one model so they always reflect the teacher's latest edits.
- Validate teacher drafts with validateDraft (minutes total, titles) instead of the reference-matching generation checks; manual wording changes must not be rejected.
- Build the plan .docx client-side with the docx package and parseLatex→OMML; formulas stay editable Word equations.
- Export each stage as an indivisible lead row followed by independently flowing paragraph rows, with a document-wide list allocator; this avoids blank pages and cross-list numbering.
- Put all generated tasks and student actions in stage scenarios and distribute unique legacy supplements on conversion; no repeated task appendix.
- Flush all mounted editable fields into the current model before exports and persist pending drafts on pagehide; this preserves active edits independently of autosave timing.
- Parse stage Markdown through stage-parts and retain teacher scenario, student actions, materials and result as separate editor fields; render both views and exports from those current fields so mode switches preserve edits.
- Use free mode (source_mode "free") when no reference exists for the subject/grade; validate against a pseudo lesson and store freeInput on the EditorPlan so regeneration reuses it.
- Select stage schemas and validation by prompt version; keep old methodology isolated. Homework stays in the final stage with empty homework.content and fixed lessonContent.
- Take colors, Onest type, radii and spacing from the Figma «СберУм АП» tokens (--ds-* in src/styles.css); this keeps the UI matching the mockup.
- Show mockup features the service lacks as disabled controls with a «Скоро» tooltip only; the user requires a 1:1 mockup without fake functionality.
- Keep «Мои уроки» (class = parallel + «А», lessons, last class) in browser storage via my-lessons.ts, beside the drafts; older drafts register on load.
- Map the mockup's lesson types onto stagesByType keys (lesson-types.ts); reference lessons keep their type, an unmapped choice goes to free generation as a note.
- Persist generationInput in editor drafts and use its promptVersion for generation, retries and adaptation; reloads must not silently switch methodology.
- Edit the lesson in place on the lesson page (LessonView receives update); there is no separate edit screen, matching the «2.0.0 Lesson» mockup.
- Current prompt: exchange with the model by its own contract (plan-contract.ts → stored Plan); the service supplies lesson constants; old version unchanged.
