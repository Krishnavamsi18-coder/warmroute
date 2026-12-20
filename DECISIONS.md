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

## Spec amendments — Bedrock blocked on the new account (2026-12-19)

| # | Change |
|---|---|
| 16 | All Bedrock code stays, behind **`AI_ENABLED`** (function env var, default `false`). With it off, every AI feature uses a deterministic fallback and the UI never shows an error or a dead button. |
| 17 | Fallbacks: Shelter Update parser → regex/keyword parser (Hindi, Hinglish, English; `khali`, `bhara`/`full`, `kambal`, `bistar`; ASCII and Devanagari digits ०-९). Triage → keyword rules (`hil nahi raha`, `behosh`, `not moving`, `unconscious` … → `not_responding` + 112 prompt). NGO verification → no AI extraction, admin manual checklist; Rekognition `CompareFaces` still runs and shows the score. Translate → original text with a language label. Classify → EN/HI word-list filter + "Report post" button; flagged or uncertain → `PENDING`. Images still go through Rekognition `DetectFaces` + `DetectModerationLabels`. Weekly report → templated EN/HI text from computed stats + rule-based recommendations. Drive Planner → allocation proportional to unmet demand and low shelter stock per zone. Feedback themes → keyword-tag counts (sanitation, safety, food, staff, cold, water). |
| 18 | Admin **AI status** card makes a 1-token Converse call and shows whether Bedrock is reachable, so `AI_ENABLED` can be flipped to `true` if AWS unblocks the account before the deadline. |
| 19 | README states: "AI agents are implemented on Amazon Bedrock but disabled in this deployment because Bedrock access was pending on the new account; deterministic fallbacks are shown." |
| 20 | SES: single verified identity in us-east-1 is used as sender, `AUTHORITY_REPORT_EMAILS`, and the SOS control-room address (SNS topic email subscription). SES sandbox: mail to unverified addresses (e.g. a user's emergency contacts) fails; the app records the attempt and shows "email couldn't be delivered (sandbox)". |
| 21 | Google sign-in is enabled at synth time only when `GOOGLE_AUTH=on` is set for the deploy, so the backend deploys before the Google client secret is stored. |
| 22 | Amazon Location **v2** APIs (Maps, Places, Routes) with a restricted Location API key for the browser (map tiles, reverse geocode, autocomplete) and IAM for the Lambda (`CalculateRouteMatrix`). Legacy map / place-index / route-calculator resources are not created. |
| 23 | Owner-scoped models use `identityClaim('sub')`, so owner fields hold the plain Cognito `sub` and Lambdas can write records on behalf of other users (e.g. offers to officers). |
| 24 | Offer timeouts: the reporter's and officer's screens call `checkOffer` every 10 s, and the `sweeps` function (EventBridge, every minute) is the backstop. EventBridge's 1-minute minimum makes a scheduler-only 60 s timeout impossible. |
| 25 | Trust and points live in a separate `Trust` model (owner read-only; Lambda writes) so users can never edit their own score. Handover codes live in `HandoverSecret` (reporter-only read) so officers never see them. |

## Build & test findings (2026-12-20)

| # | Decision | Why |
|---|---|---|
| 26 | Custom mutations named `submitReport` / `publishPost` | `createReport` / `createPost` collide with Amplify's generated model mutations. |
| 27 | Weekly cron uses numeric day-of-week (`30 3 ? * 2 *`) | Amplify's schedule parser rejects `MON`. |
| 28 | CloudWatch alarm covers 5 functions (10 metrics) | Metric-math alarms allow at most 10 metrics; the dashboard still shows every function. |
| 29 | Lambda handlers read `event.fieldName` (top level) | Amplify Gen 2 resolver payload is `{ typeName, fieldName, arguments, identity }`, not AppSync's `info`. |
| 30 | Browser Location key: `geo-maps:*`, `forceUpdate: true`; style URL `/v2/styles/Standard/descriptor` | Key restrictions accept only `geo-maps:*` for full map rendering; in-use keys need ForceUpdate; the path is singular. |
| 31 | MapLibre 6 worker supplied via `?worker&url` + `setWorkerUrl` | Its default worker URL breaks under Vite dependency pre-bundling. |
| 32 | Places `SearchText` uses only `Filter.BoundingBox` (Delhi) | `BiasPosition` and `BoundingBox` are mutually exclusive. |
| 33 | `checkReport` only re-dispatches `NEW` reports older than 20 s | Prevents a duplicate offer race between `submitReport` and the autopilot/sweeps. |
| 34 | Default active role = most specific group the user holds | Fresh sign-ins of officers otherwise landed on citizen tabs. |
| 35 | Helper chat launcher lives in the header for signed-in users; floating pill only for guests | Floating bubble covered primary actions on 360 px screens next to SOS. |
| 36 | Authorization letters are uploaded as photos (JPEG/PNG/WebP) | Keeps one path for Rekognition / Nova image blocks; the form tells users to photograph PDFs. |
| 37 | `amplify.yml` falls back to `npm install` if `npm ci` fails | Lockfile written by npm 11 locally drifted from the build image's npm. |
| 38 | Weekly report email attaches the PDF (SES raw email) instead of a 7-day pre-signed link | Pre-signed URLs from Lambda role credentials expire with the session (hours), so a 7-day link would break. The portal serves fresh links on demand. |
| 39 | Fonts load non-blocking, HTML carries a static splash, framer-motion runs through `LazyMotion` (`m` + lazily imported `domMax`) | Lighthouse mobile: render-blocking Google Fonts CSS and 95 KB of eager animation code delayed first paint. Initial `ui` chunk went from 95 KB to 49 KB gzipped. |
| 40 | Blank pages fixed at the root: lazy routes reload once on a missing chunk, a global bilingual ErrorBoundary, stored-but-invalid tokens are cleared on the sign-in page, service worker never caches failed responses | Tabs opened before a redeploy were requesting chunk names that no longer existed and unmounting to white; a stale session left the Authenticator rendering an empty child. |
| 41 | Design tokens live in `src/styles/tokens.css` as Tailwind v4 `@theme` (no `tailwind.config`) | Tailwind v4 reads its config from CSS; one file is both the CSS variables and the utilities. A one-off codemod snapped existing spacing, radii and colours to the scale. |
| 42 | Self-hosted fonts via `@fontsource` (Bricolage Grotesque, Inter, Tiro Devanagari Hindi, Noto Sans Devanagari) | No third-party font request, no render-blocking CSS, `font-display: swap`; Devanagari loads only on Hindi text thanks to `unicode-range`. |
| 43 | GSAP + ScrollTrigger for the story, with Lenis smooth wheel scrolling driven by the GSAP ticker; touch and the map screens keep native scrolling | Slow, weighted scrolling gives the eloqwnt-style feel the owner asked for; phones keep native touch scrolling for pinned scenes, and map screens keep the wheel for zooming. |
| 44 | Story camera moves tween the SVG `transform` attribute as a matrix instead of GSAP `scale` + `svgOrigin` | Changing `svgOrigin` between tweens left a residual offset (GSAP origin smoothing); explicit matrices are exact in every direction of scrubbing. |
| 45 | Warmth Quest is derived on the client from verified rewards (`shared/quest.ts`, unit-tested); chests and revealed badges are remembered per device | No new backend writes, so integrity rules stay where they were: points only for verified actions, frozen for low trust, no individual leaderboards. |
| 46 | Saath reactions map to counters: Shukriya → `likes`, Garmi → `cheers`, new `warmth` and `kambals`; warmth is one-way | Reuses existing data; Send warmth is a press-and-hold gesture that can't be taken back. |
| 47 | Feature tiles are recorded with the Chrome DevTools screencast + ffmpeg, not Playwright `recordVideo` | `recordVideo` produced no file on this Windows profile path; screencast frames with their timestamps give the same smooth result. |
| 48 | Charts keep a validated four-hue palette (ember, blue, jade, gold); multi-series charts show at most four lines | The previous six-hue palette included purple and pink; the brief bans purple and the dataviz method folds extra series rather than inventing hues. |
| 49 | Lint stays on oxlint (ESLint rule set) rather than adding ESLint + Prettier | Same rules, an order of magnitude faster; reformatting the whole codebase hours before submission was not worth the risk. |
| 50 | Home tile clips ship as animated WebP, not MP4 | The Amplify Hosting SPA rewrite rule serves `.mp4` as `index.html`; `.webp` already passes through, so no console change is needed. The clip loads only when its tile is near the screen. |
| 51 | Every page ends with at least 10rem (30% of the screen) of empty space | The last button (Sign in, Send feedback) must always scroll well clear of a bottom nav or a taskbar overlapping the window. |
