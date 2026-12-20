# WarmRoute

**No one should spend a cold night alone.** *Koi bhi raat thand mein akela na guzaare.*

WarmRoute is a bilingual (English and हिन्दी) web app for Delhi winters. When you see someone sleeping out in the cold, you report them in under a minute; WarmRoute sends the nearest verified NGO officer, finds a shelter bed that is actually free, and shows you help arriving. The officer asks first, and the person chooses. Built on AWS for the WeMakeDevs × AWS Builder Center **Winter Hacks 2026**.

**Live:** https://main.d28335p1jb14yv.amplifyapp.com
**Docs:** [ARCHITECTURE.md](ARCHITECTURE.md), [DECISIONS.md](DECISIONS.md), [DEMO_SCRIPT.md](DEMO_SCRIPT.md), [docs/design-guardrails.md](docs/design-guardrails.md)

> All data in this deployment is **simulated**. Shelters are fictional, placed at real Delhi neighbourhoods.

| Report in under a minute | Live dispatch | Shelter beds, live |
|---|---|---|
| ![Report flow](public/media/tiles/report.webp) | ![Dispatch map in the story](public/media/tiles/dispatch.webp) | ![Live shelter board](public/media/tiles/live.webp) |
| **Warmth Quest** | **Saath community** | **Donor need map** |
| ![Warmth Quest](public/media/tiles/quest.webp) | ![Saath feed](public/media/tiles/saath.webp) | ![Donor need map](public/media/tiles/donor.webp) |

## The experience

- **Home: "Ek Raat, Ek Kambal".** A seven-scene illustrated story, pinned and scrubbed with GSAP ScrollTrigger, from a 3 °C midnight to dawn over the Delhi skyline: the passer-by who stops, the real report UI inside her phone, the dispatch map, the officer who asks first, the blanket and the lit rain basera. Autoplay, skip, seven progress dots, tap and swipe on phones, seven still frames with reduced motion. The page itself warms from midnight navy to dawn as you scroll.
- **Three doorways to sign in.** *Raahgir* (citizen) lights a diya when you sign in; *Saathi Ops* (NGO officer) is an ops console with a live radar and a clearance-scan tracker for officers awaiting approval; *Partner* (shelter, donor, government) is a paper ledger with a live split-flap board of free beds.
- **Report → dispatch → handover → shelter.** Four-step report, ride-app style tracking with a handover code, the person's choices read aloud, bed holds.
- **Warmth Quest.** Ranks from Chingari to Suraj, a thermometer XP bar, nightly and weekly quests with Kambal Chests, rarity-framed badges, streaks with freeze tokens, an interactive Night Sky and a mohalla league. Everything comes from verified help only, and nobody being helped is ever ranked.
- **Saath.** Drives rail with RSVP and live progress, a feed with Send warmth (press and hold), Garmi, Shukriya and Kambal reactions, automatic Blanket Journey posts, and a dignity rule against posting faces.

## Demo accounts (simulated data)

Password for every account: **`WarmRoute@2026`**

| Role | Email | Try |
|---|---|---|
| Citizen | `citizen1@warmroute.demo` | Report someone, watch the officer arrive, Warmth Quest, Saath |
| Citizen (low trust) | `citizen14@warmroute.demo` | Reports need an officer's check; recovery rules |
| Citizen (Honor) | `citizen2@warmroute.demo` | Gold ring, higher priority |
| NGO officer | `officer1@warmroute.demo` | Go On Duty, accept offers, handover, wishes, bed hold |
| Shelter manager | `manager1@warmroute.demo` (Yamuna Pushta) · `manager2` (Kashmere Gate) · `manager3` (Nizamuddin) | Beds/blankets counters, incoming arrivals, voice update, API key |
| Donor | `donor1@warmroute.demo` | Need map, drive planner, QR batches, Blanket Journey |
| Government authority | `authority@warmroute.demo` | Weekly reports (Generate now), insights, Excel export |
| Admin | `admin@warmroute.demo` | **Demo night**, verification queue, SOS console, appeals, moderation, QR posters, AI status |

Officers 2–10 are **simulated**: while `DEMO_MODE=true` they stay on duty and an autopilot accepts, moves, verifies and completes jobs — so any report you file gets a full end-to-end response. **Admin → Demo night → Start the cold night** plays a scripted night (including one decline and one false report).

## Design

One design system, written down: [src/styles/tokens.css](src/styles/tokens.css) (8-point spacing, radii 8/16/full, one shadow and one ember glow, Bricolage Grotesque and Inter with Tiro and Noto Devanagari, self-hosted) and the binding checklist in [docs/design-guardrails.md](docs/design-guardrails.md): no purple, no emojis in the UI, no fake testimonials, hover effects of 2 px at most, loading, empty and error states everywhere, and `prefers-reduced-motion` respected. Motion is reserved for signature moments: the story, the doorways, the chest and Send warmth.

## Quality and tests

```bash
npm test            # 46 unit tests: dispatch ranking, trust, points, parsers, quest model, EN/HI key parity
npm run typecheck   # strict TypeScript
npm run lint        # oxlint (ESLint rules)
npm run smoke       # Playwright: every route signed out and as each demo role; fails on errors or a blank page
npm run clips       # re-record the home page feature tiles from the seeded demo
```

## AWS services and exactly where each is used

| Service | Where |
|---|---|
| **AWS Amplify Gen 2** | Backend as TypeScript code (`amplify/`), fullstack CI/CD hosting from this repo (`amplify.yml`) |
| **Amazon Cognito** | Email + Google sign-in; groups `CITIZEN`, `OFFICER`, `SHELTER_MANAGER`, `DONOR`, `AUTHORITY`, `ADMIN`; post-confirmation trigger; identity pool for guest reads |
| **AWS AppSync** | GraphQL API, ~45 custom operations, real-time subscriptions (shelter beds, offers, officer position, notifications) |
| **Amazon DynamoDB** | All models; TTL deletes exact report coordinates, offers, codes after 72 h |
| **AWS Lambda** | `api` (reports, dispatch, jobs, trust, SOS, feedback, community, donors, admin), `ai`, `sweeps`, `cold-night`, `weekly-report`, `occupancy-api`, `speech`, `seed`/demo autopilot, auth triggers |
| **Amazon S3** | Verification documents (private, 30-day lifecycle), community images, weekly PDFs |
| **Amazon Location Service (v2)** | Dark map tiles, landmark search, reverse geocoding of report pins, **CalculateRouteMatrix** ETAs to rank officers and shelters, navigation routes |
| **Amazon Bedrock (Nova Lite / Pro, in-Region)** | Shelter-update parser, report triage, document extraction (image blocks), translation/classification, policy report, drive planner, helper chat — all **behind `AI_ENABLED`** (see below) |
| **Amazon Rekognition** | Selfie-to-ID `CompareFaces`; dignity guard `DetectFaces` on post images; `DetectModerationLabels` |
| **Amazon Polly** | Neural *Kajal* voice (hi-IN / en-IN): officer offer alerts, the person's wishes, survey questions |
| **Amazon EventBridge** | `sweeps` every minute, cold-night check daily 18:00 IST, weekly report Mondays 09:00 IST |
| **Amazon SES** | Weekly report (with PDF attachment), verification decisions, SOS emails to emergency contacts |
| **Amazon SNS** | `SosTopic` → NGO control-room email; ops alarm topic |
| **Amazon API Gateway** | REST `POST /shelters/{id}/occupancy` for shelters on other systems |
| **Amazon CloudWatch** | Logs, ops dashboard, alarm when Lambda error rate > 5 % in 5 minutes |
| **AWS Budgets** | Cost guard (set up in the console) |

### About the AI

**AI agents are implemented on Amazon Bedrock but disabled in this deployment because Bedrock access was pending on the new account; deterministic fallbacks are shown.** Every feature works without AI: a Hindi/Hinglish/English regex parser for shelter updates (including Devanagari digits), keyword triage ("hil nahi raha", "behosh", "unconscious" → *Not responding* + 112), a manual verification checklist (Rekognition face match still runs), templated EN/HI weekly reports with rule-based recommendations, proportional drive allocation, and EN/HI word-list moderation (uncertain posts wait for an admin). **Admin → AI status** makes a 1-token Converse call; when it succeeds, set `AI_ENABLED=true` and redeploy.

**Principle:** life-relevant decisions — who gets dispatched, which bed is held, trust penalties, approvals — are deterministic code or human decisions. AI handles language, documents, summaries and planning suggestions, and any number it writes is checked against tool results.

## Privacy, safety and dignity

- No photos of homeless people: the report flow has no camera; images with faces are blocked by Rekognition.
- Exact report coordinates expire after 72 hours (DynamoDB TTL); permanent outcomes keep only a geohash zone.
- Location is used only in the foreground: when reporting, or while an officer is On Duty with the tab open. Officers are visible to a reporter only during that reporter's job.
- Verification documents auto-delete after 30 days (S3 lifecycle). Phone numbers and emails are never exchanged between reporters and officers.
- AI never makes approvals, dispatch, or penalty decisions. WarmRoute does not replace emergency services — 112 is always one tap away, and SOS (long-press 1.5 s) dials 112 while alerting the control room.

## REST occupancy endpoint

Managers create a key in the console (*Update from another system*); only its SHA-256 hash is stored.

```bash
curl -X POST "https://<api-id>.execute-api.us-east-1.amazonaws.com/v1/shelters/<shelterId>/occupancy" \
  -H "x-shelter-key: wrk_xxxxxxxxxxxxxxxx" -H "content-type: application/json" \
  -d '{"bedsOccupied": 42, "blanketsInStock": 30}'
# 200 {"ok":true,...}   ·   403 {"error":"invalid_key"}   ·   400 on bad input
```
The URL is `custom.occupancyApiUrl` in `amplify_outputs.json`.

## Run locally

Requirements: Node 20+, AWS credentials for us-east-1.

```bash
npm install
npx ampx sandbox secret set AUTHORITY_INVITE_CODE   # any value; government invite code
npx ampx sandbox --once                             # deploys your personal cloud sandbox, writes amplify_outputs.json
npm run seed                                        # simulated shelters, officers, accounts and 4 weeks of history
npm run dev                                         # http://localhost:5173
npm test                                            # unit tests (see Quality and tests)
```

Google sign-in: set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` as secrets and deploy with `GOOGLE_AUTH=on`.

## Deploy

Amplify Hosting is connected to `main` (fullstack: `npx ampx pipeline-deploy`). Environment variables: `DEMO_MODE`, `AI_ENABLED`, `SES_FROM_EMAIL`, `AUTHORITY_REPORT_EMAILS`, `CONTROL_ROOM_EMAIL`, `APP_URL`, and `GOOGLE_AUTH=on` once the Google secrets exist. Secrets (Hosting → Secrets): `AUTHORITY_INVITE_CODE`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.

## Limitations

- Simulated data only; a real pilot needs NGO onboarding and a partnership with the Delhi Urban Shelter Improvement Board.
- SES is in sandbox mode: email reaches verified addresses only (the app shows when an email couldn't be delivered).
- No SMS: Indian SMS requires DLT registration. Notifications are in-app, browser notifications and email.
- Bedrock was blocked on the new AWS account during the hackathon (see above).
- Voice input uses the browser's Web Speech API; on unsupported browsers a typed field is shown.
- Warmth Quest chests and revealed badges are remembered per device (localStorage); points and badges themselves come from the server's verified history.

## Next steps

IVR / missed-call updates for shelter managers without smartphones; more cities; integration with municipal shelter boards; officer offline mode; WhatsApp-based reporting once DLT/business verification is in place.
