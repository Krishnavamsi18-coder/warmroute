# WarmRoute — Decisions log

| # | Decision | Why |
|---|---|---|
| 1 | React 18 + TypeScript 5.9 pinned (Vite template defaulted to React 19 / TS 7) | Spec fixes React 18; Amplify Gen 2 backend tooling (ampx, CDK synth) expects the classic `tsc`. |
| 2 | `strict: true` added to `tsconfig.app.json` | The current Vite template drops `strict`; without it Amplify's typed Data client collapses model inputs to `string[]`. |
| 3 | Tailwind v4 component classes (`btn-primary`, `card`, `field`, …) declared with `@utility`, not `@layer components` | Tailwind v4 cannot `@apply` classes from `@layer components`. |
| 4 | `amplify_outputs.json` loaded with `import.meta.glob` | App still builds and shows a clear bilingual "backend not connected" message before the first sandbox deploy. |
| 5 | Onboarding role grant goes through a `chooseRole` Lambda mutation (CITIZEN always; DONOR immediate; AUTHORITY needs invite code; OFFICER / SHELTER_MANAGER become PENDING applications) | Group membership must never be writable from the client. |
| 6 | Authority invite code stored as Amplify secret `AUTHORITY_INVITE_CODE` for Phase 0 | Simplest safe option; admin-generated codes stored in DynamoDB can replace it in Phase 4. |
| 7 | No third-party "Amplify" skills installed from the skills registry | The only matches had 1–5 installs from unknown authors; official AWS MCP servers (aws-knowledge, aws-docs) cover API lookups instead. |

## Spec amendments — AWS Free plan (2026-12-19)

These override the original build prompt wherever they conflict.

| # | Change | Replaces |
|---|---|---|
| 8 | **Bedrock: in-Region on-demand models only.** `BEDROCK_MODEL_LITE=amazon.nova-lite-v1:0`, `BEDROCK_MODEL_PRO=amazon.nova-pro-v1:0`, us-east-1. No `us.`/`apac.` cross-Region inference profiles. IAM scoped to `arn:aws:bedrock:us-east-1::foundation-model/amazon.nova-*` (`bedrock:InvokeModel`, `bedrock:InvokeModelWithResponseStream`; Converse uses these actions). | `us.amazon.nova-*` inference profiles (cross-Region inference is not available on the Free plan). |
| 9 | **Removed entirely: Amazon Textract, Transcribe, Translate, Comprehend.** No SDK clients, no IAM permissions, not listed in the README service table. | Sections 3, 11, 12, 14 and 23 usages. |
| 10 | **NGO verification extraction = Nova Lite multimodal** (Converse API `image` content block) on the ID card and authorization letter, returning strict JSON `{personName, ngoName, darpanId, designation, issueDate}`. Rekognition `CompareFaces` (selfie vs ID) kept. Darpan regex check and name/NGO consistency are deterministic code on that JSON. Admin still approves; AI never approves. PDF letters must be uploaded as images (JPEG/PNG), or the first page is rendered to an image client-side. | Textract `AnalyzeID` / `DetectDocumentText`. |
| 11 | **Voice input = browser Web Speech API** (`SpeechRecognition`, `lang` = `hi-IN` or `en-IN` from the UI language) for report notes, survey answers and manager updates. When unsupported (e.g. Firefox), the mic button is hidden and a typed field is shown with a bilingual hint. Voice audio is never uploaded; only the text is stored (so `Report.voiceNoteKey` is dropped). | Amazon Transcribe `hi-IN` / `en-IN`. |
| 12 | **Polly kept** (Hindi `Kajal` neural, English `Kajal` en-IN) for read-aloud of survey questions, person's-wishes options and officer dispatch alerts. | — |
| 13 | **One Lambda `language-tools`** using Nova Lite with strict JSON output for two operations: `translate` (EN↔HI) and `classify` (`{sentiment: POSITIVE|NEGATIVE|NEUTRAL|MIXED, toxic: bool, reasons: string[]}`). Translations cached on the record (`textTranslated`) and in a hash-keyed cache so the same text is never sent twice. Output is validated against a schema; anything that fails to parse counts as an error. | Amazon Translate + Comprehend. |
| 14 | **Moderation fail-safe:** if Bedrock errors, times out or returns invalid JSON, the post/comment/review is saved as `PENDING` and shown in the admin moderation queue. Never auto-approved on failure. Feedback ratings are still saved immediately (sentiment filled later or left `UNKNOWN`). | — |
| 15 | **Single Region: us-east-1.** No multi-Region or cross-Region features. | — |
