<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting published git history.
<!-- LOVABLE:END -->

- Generate each subject/grade reference JSON (src/data/reference) with scripts/build-references.py from the uploaded spreadsheets, keeping source lesson types; never hand-edit.
- Load references on demand (loadLessons/useLessons; getLessons reads loaded ones only), never all statically; they total several MB.
- Apply identical generation and validation rules to every reference: no per-course or per-lesson prompts, gates or titles; future compound concepts go to the model as guidance only (owner's decision 16.12).
- Resolve lessons, context, validation, display titles and draft IDs by subject, grade and lesson number; this prevents same-number lessons from different courses colliding while retaining legacy sixth-grade draft IDs.
- Digest keys: legacy for mathematics 6 (number) and algebra (grade × 1000 + number), else subject code × 100000 + grade × 1000 + number; course histories stay isolated.
- Build the prompt and AI request in server-only modules and never send keys to the browser; the prototype shows request bodies and raw answers (trace) at the owner's request.
- Use the same-origin streaming TanStack Start route for lesson generation and regeneration; heartbeat frames keep long validations connected while only complete server-validated plans reach teachers.
- Rank lessons by the academic calendar (Mon–Fri teaching dates outside inclusive vacations, grade-1 break only for grade 1) without filtering any out; teachers keep the full syllabus and accurate lesson load.
- Generate with the teacher-selected openai/gpt-6-luna or GigaChat/GigaChat-4-708B-A41, both through Cloud.ru Foundation Models, never substituting the other; reject plans whose stage minutes do not total the chosen duration.
- Derive control-work display titles from the reference section without changing lessonTopic; this preserves exact source matching while making titles meaningful in the UI and downloads.
- Pass the full passed-lesson list, forbidden future concepts, series position and digests of earlier series plans (stored server-only in lesson_plan_digests) to generation, and reject plans failing the context checks; this prevents repeated tasks and knowledge from later lessons.
- Build the technological lesson card (form 1 of the uploaded «Положение о ТКУ») client-side from the already validated plan, without a second AI request, and export it as a Word-compatible HTML .doc with MathML formulas; this keeps the card consistent with the checked plan and costs no extra generation.
- Keep the editable plan as the versioned EditorPlan model (plan-model.ts, restricted HTML with <span data-tex> formulas), converting legacy Markdown Plans on open; Markdown, JSON and Word exports all read this one model so they always reflect the teacher's latest edits.
- Validate teacher drafts with validateDraft (minutes total, titles) instead of the reference-matching generation checks; manual wording changes must not be rejected.
- Build the plan .docx client-side with the docx package and parseLatex→OMML; formulas stay editable Word equations.
- Export each stage as an indivisible lead row plus flowing paragraph rows, with a document-wide list allocator.
- Put generated tasks in stage scenarios.
- Flush mounted editable fields into the model before exports; persist pending drafts on pagehide.
- Parse stage Markdown through stage-parts and retain teacher scenario, student actions, materials and result as separate editor fields; render both views and exports from those current fields so mode switches preserve edits.
- Use free mode (source_mode "free") when no reference exists for the subject/grade; validate against a pseudo lesson and store freeInput on the EditorPlan so regeneration reuses it.
- Use only the latest uploaded prompt; homework stays in the final stage, homework.content empty.
- Take colors, Onest type, radii and spacing from the Figma «СберУм АП» tokens (--ds-* in src/styles.css); this keeps the UI matching the mockup.
- Show mockup features the service lacks as disabled controls with a «Скоро» tooltip only; the user requires a 1:1 mockup without fake functionality.
- Keep «Мои уроки» (class = parallel + «А», lessons, last class) in browser storage via my-lessons.ts, beside the drafts; older drafts register on load.
- Map lesson types onto stagesByType keys (lesson-types.ts); an own topic defaults to «Изучение нового».
- Persist generationInput in drafts and reuse its model for generation, retries and adaptation; pre-selection drafts default to Luna.
- Edit the lesson in place (LessonView receives update); no edit screen.
- Exchange only by the current contract (plan-contract.ts → stored Plan).
- Derive `operation` on the server from what differs from the reference row; a changed type validates against an effective lesson.
- editorToPlanJson feeds the JSON download and `basePlan`; never persist basePlan or attachment text in drafts.
- Match an own topic to a reference row lexically (reference-matcher.ts), as orientation only.
- Read docx/pdf in the browser (attachment-text.ts); images go to /api/attachment-text.
