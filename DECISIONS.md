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
