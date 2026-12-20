# WarmRoute — Architecture

Everything runs in **us-east-1**, deployed with **AWS Amplify Gen 2** (backend as TypeScript code).

```mermaid
flowchart LR
  subgraph Client["React PWA (EN / हिन्दी)"]
    C1[Citizen: report + live status]
    C2[Officer: duty, offers, job]
    C3[Shelter manager console]
    C4[Live dashboard / donors / authority / admin]
  end

  subgraph Auth["Amazon Cognito"]
    UP[User pool: email + Google<br/>groups = roles]
    IP[Identity pool: guest read]
  end

  subgraph API["AWS AppSync (GraphQL + subscriptions)"]
    M[(Amplify Data models)]
    CO[Custom queries / mutations]
  end

  subgraph Fn["AWS Lambda"]
    APIF[api: reports, dispatch, jobs,<br/>trust, SOS, feedback, donors, admin]
    AIF[ai: language tools, parsers,<br/>triage, planner, verification]
    SW[sweeps: offer timeouts,<br/>escalation, bed holds]
    CN[cold-night]
    WR[weekly-report]
    OCC[occupancy-api]
    SP[speech]
    SEED[seed + demo autopilot]
  end

  DDB[(Amazon DynamoDB<br/>TTL 72 h on exact locations)]
  S3[(Amazon S3<br/>verification docs 30-day lifecycle,<br/>post images, weekly PDFs)]
  LOC[Amazon Location Service v2<br/>Maps · Places · Routes]
  BR[Amazon Bedrock Nova<br/>behind AI_ENABLED]
  REK[Amazon Rekognition]
  POL[Amazon Polly — Kajal]
  EB[Amazon EventBridge schedules]
  SES[Amazon SES]
  SNS[Amazon SNS warmroute SOS topic]
  CW[Amazon CloudWatch<br/>alarm + dashboard]
  APIGW[API Gateway REST<br/>POST /shelters/:id/occupancy]
  OM[Open-Meteo forecast]

  Client -- sign in --> UP
  Client -- guest --> IP
  Client -- GraphQL / subscriptions --> API
  Client -- tiles, reverse geocode, search, routes (API key) --> LOC
  API --> M --> DDB
  CO --> APIF & AIF & SP & WR & SEED
  APIF -- route matrix ETAs --> LOC
  APIF --> REK
  APIF --> SES
  APIF --> SNS
  APIF --> S3
  AIF --> BR
  AIF --> REK
  SP --> POL
  EB --> SW & CN & WR
  WR --> S3
  WR --> SES
  CN --> OM
  APIGW --> OCC --> M
  SW --> M
  Fn -. logs/metrics .-> CW
  CW -- alarm --> SNS
```

## The life-critical path

1. **Report** (`submitReport`): Delhi bounding box, rate limits (3 open / 6 per hour; 1 open for low-trust), priority score (`shared/priority.ts`), 4-digit handover code stored in a reporter-only `HandoverSecret`.
2. **Dispatch** (`_lib/dispatch.ts` + `shared/dispatch-rank.ts`): on-duty approved officers seen in the last 10 min within 8 km → 5 nearest → **Amazon Location `CalculateRouteMatrix`** ETAs (haversine fallback) → rank `eta + blanket penalty − (rating−3)×2` → 60-second `Offer` delivered by AppSync subscription with a Polly voice alert.
3. **Timeouts / escalation**: the reporter's and officer's screens call `checkOffer` every 10 s; the `sweeps` Lambda (EventBridge, every minute) is the backstop. After 5 declines/timeouts (or nobody eligible) → `ESCALATED`: open job to everyone within 15 km, admin alert, honest message to the reporter, retry every 2 minutes for an hour.
4. **Live tracking**: officer pushes position every 15 s while On Duty; it's mirrored onto the reporter's `Report` only during the job.
5. **Handover**: code match → verified; or "found, reporter gone" (verified), "not found" (no penalty), "false" (only ≥ 2 min after arrival, reason + note).
6. **Person's wishes**: blanket (optional donor-batch QR), shelter bed (category-matched, route-ranked, 45-minute `BedHold` visible live to the manager), food, medical (112 + hospital list), or leave alone.
7. **Outcome**: anonymised `Outcome` (geohash6 only), trust update (`shared/trust-config.ts`), cold-weighted Warmth Points (`shared/points.ts`), a star in the reporter's Night Sky on the Warmth Quest screen (quests, badges and streaks are derived in `shared/quest.ts` from verified rewards only).

## Design choices worth knowing

- **One resolver Lambda (`api`)** routes ~45 custom operations — one cold start, one IAM role to audit.
- **Lambdas write through AppSync** (Amplify data client, IAM) rather than straight to DynamoDB, so every write fans out to subscriptions — that's what makes the dashboard and the reporter map live.
- **Owner fields hold the Cognito `sub`** (`identityClaim('sub')`) so Lambdas can create records owned by other users (offers to officers, notifications).
- **Data-stack functions get Cognito/S3 permissions in `backend.ts`**, not via `defineAuth`/`defineStorage` access, which would create a nested-stack cycle.
- **AI is optional by construction**: every Bedrock call is behind `AI_ENABLED` and has a deterministic fallback (see DECISIONS.md #16–19).

## Frontend structure (UI overhaul)

- `src/styles/tokens.css`: the design system as a Tailwind v4 `@theme` (colours, type ramp, radii, shadow, glow, motion).
- `src/components/ui/*`: shared primitives (Button with loading state, LinkArrow, Section, Badge, Grain, SplitText, Counter, Toast, Skeleton, Modal/Sheet, Stepper, Notice, Empty).
- `src/components/shell/*`: collapsing header, full-screen menu, first-visit loader, night-curtain route transition; `src/lib/smoothScroll.ts` runs Lenis (off on map screens and for reduced motion); `src/components/ErrorBoundary.tsx` keeps a bilingual card on screen instead of a blank page; `src/lib/lazy.ts` reloads once when a chunk from an older deploy is gone.
- `src/features/home/*`: hero plus the lazily loaded story (`story/StoryArt.tsx` SVG world, `story/buildStoryTimeline.ts` GSAP timeline with scene labels, `story/StoryStage.tsx` scroll/film/still modes) and post-story sections.
- `src/features/auth/*`: the three doorways sharing `AuthPanel` (Amplify Authenticator plus stale-session recovery).
- `src/features/quest/*` and `src/features/saath/*`: Warmth Quest and the community feed.
- `tests/e2e/smoke.e2e.ts`: Playwright route smoke test; `scripts/record-clips.mjs`: home tile clips via the DevTools screencast and ffmpeg, saved as animated WebP.
