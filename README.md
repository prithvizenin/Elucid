<div align="center">

# Elucid

**Evidence-backed project briefs for freelancers.**

Paste a vague client message. Get every requirement quoted and sorted into
**Confirmed**, **Unclear**, and **Missing** — plus ranked risks, client questions,
an editable draft brief, and a scope-drift check.

[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js&logoColor=white)](https://nextjs.org)
[![React](https://img.shields.io/badge/React-19-087ea4?logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Gemini](https://img.shields.io/badge/AI-Gemini-4285F4?logo=google&logoColor=white)](https://ai.google.dev/)
[![NVIDIA](https://img.shields.io/badge/Fallback-NVIDIA%20Nemotron-76B900?logo=nvidia&logoColor=white)](https://build.nvidia.com/)
[![Neon Postgres](https://img.shields.io/badge/DB-Neon%20Postgres-0766A8?logo=postgresql&logoColor=white)](https://neon.tech/)
[![Zod](https://img.shields.io/badge/Validation-Zod-3E6877?logo=typescript&logoColor=white)](https://zod.dev)

**Built for the Code United India hackathon by Team Bruteforce.**

</div>

---

## Why Elucid

Freelancers lose time and money to messages like:

> “Need a cool, snappy video for our new product, ASAP. Make it feel premium. Thanks!”

Then the deadline, length, platform, revision count, and usage rights were never agreed.

Elucid reads the message against a work-type rulebook and shows exactly what the
client **did** say, what they were **vague** about, and what they **never mentioned**.
Every Confirmed or Unclear finding carries an exact quote from the original message.
Nothing leaves the workspace until the freelancer reviews it and chooses to copy or share it.

![Elucid cover screen with an annotated worked example](docs/screenshots/01-cover.png)

---

## What Elucid Does

| Area | What it gives you |
| --- | --- |
| **Rulebooks** | Decision packs for Video, Graphic design, and Website, plus a classify-only “Something else” mode. |
| **Evidence-backed findings** | Confirmed, Unclear, and Missing requirements with exact quotes and character offsets. Missing findings never invent a quote. |
| **Triage at a glance** | A decisions-resolved score, open-item counts, and possible contradiction or timeline-clash warnings. |
| **Ranked risks and questions** | Ordered by priority, with editable questions and one-click copy. |
| **Editable draft brief** | Toggle findings, add notes and scope additions, copy the brief as text, or print/save it as PDF. |
| **Scope-drift check** | Paste the client’s later message to see which new asks fall outside confirmed scope and add selected items to the brief. |
| **Browser-local client confirmation** | Open `/?view=client` on the same browser to answer the question list without an account. Answers stay in that browser (demo). |
| **Session restore** | The current analysis, notes, question edits, and brief checkboxes are saved in `localStorage`. |

### Screens

| Choose work type | Findings workspace |
| --- | --- |
| ![Work type selection](docs/screenshots/02-work-type.png) | ![Findings with exact quotes and statuses](docs/screenshots/04-findings.png) |

| Ranked questions | Scope check |
| --- | --- |
| ![Ranked client questions](docs/screenshots/05-questions.png) | ![New requests flagged outside confirmed scope](docs/screenshots/07-scope-check.png) |

| Draft brief | Client confirmation |
| --- | --- |
| ![Editable draft brief](docs/screenshots/06-brief.png) | ![No-login client confirmation form](docs/screenshots/08-client-confirm.png) |

---

## Status at a Glance

| Capability | Current status |
| --- | --- |
| Work-type selection, message analysis, Findings / Risks / Questions / Brief / Scope tabs | **Working in the UI** |
| AI-enhanced analysis with deterministic fallback | **Working** when API keys are configured; falls back automatically when they are not |
| Copy questions, copy brief, add scope items, browser session restore | **Working in the UI** |
| Print / save as PDF | **Working** through the browser print dialog (`window.print()`) |
| Client confirmation | **Browser-local demo** — answers stay on the same device and are not sent back |
| Saved briefs and confirmations in Neon | **API routes implemented**, but not connected to the current UI |
| Cross-device share link | **Partial** — `?d=` payload is supported by the page, but the UI does not generate it |

---

## How It Works

```mermaid
flowchart TD
    A[Cover] --> B[Choose work type]
    B --> C[Paste client message]
    C --> D["POST /api/analyse"]
    D --> E[Zod validation + rate limit]
    E --> F[Deterministic rulebook baseline]
    F --> G[Gemini analysis]
    G -->|success| H[Validate quotes and merge into rulebook]
    G -->|failure| I[NVIDIA Nemotron fallback]
    I -->|success| H
    I -->|failure| J[Keep deterministic baseline]
    H --> K[Workspace]
    J --> K
    K --> L[Findings · Risks · Questions · Brief]
    K --> M["POST /api/scope-check"]
    M --> N[Scope check tab]
    K --> O["/?view=client"]
```

1. Pick a craft and paste the client’s message.
2. `POST /api/analyse` validates the request, runs the deterministic rulebook engine, then tries AI extraction.
3. Valid AI findings are merged back into the rulebook’s required decisions. If AI is unavailable, the deterministic result is returned.
4. Work through Findings, Risks, Questions, Brief, and Scope check.
5. Optionally share the browser-local client confirmation view.

---

## Architecture

### Frontend

- **Next.js 16 App Router**, **React 19**, **TypeScript strict mode**, and hand-written CSS.
- `app/page.tsx` renders either the freelancer app or the client confirmation view when the URL contains `?view=client`.
- `components/ElucidApp.tsx` owns the main flow and state, including `localStorage` persistence and API calls.
- `components/views/` contains the cover, work-type picker, message input, analysis loader, workspace, client confirmation, and the five workspace tabs.
- The workspace tabs are **Findings**, **Risks**, **Questions**, **Brief**, and **Scope check**.
- If a fetch to `/api/analyse` or `/api/scope-check` fails, the UI falls back to the bundled deterministic engine.

### Backend and AI Pipeline

- **`POST /api/analyse`**
  1. Applies an in-memory rate limit: 20 requests per 60 seconds per IP.
  2. Parses and validates the body with Zod: `workType` is one of `video`, `graphic`, `web`, `other`; `message` is 1–5,000 characters.
  3. Runs `analyse()` from `lib/engine.ts` as the reliable baseline.
  4. Calls `callAIWithFallback()` from `lib/ai.ts`:
     - **Primary:** Gemini model `gemini-3.5-flash-lite` via `@google/generative-ai`.
     - **Fallback:** NVIDIA model `nvidia/nemotron-3.5-lightning-30b-a3b` via NVIDIA’s chat-completions REST API.
  5. Validates every AI finding before using it:
     - Must match a real rulebook `decisionId`.
     - Confirmed and Unclear findings must include a quote that appears exactly in the original message; offsets are recomputed on the server.
     - Missing findings must have `null` quote and offsets.
  6. Merges valid AI findings per rulebook decision in rulebook order. If a decision has no valid result, the deterministic finding is kept and any missing decision is synthesized.
  7. Adds model-suggested conflicts with a `model suggestion — verify` note.
  8. If both AI providers fail, keeps the deterministic results and adds an `AI model error` entry to `conflicts`.

  **Note:** AI merging applies to the three rulebook-backed work types (`video`, `graphic`, `web`). The `other` work type has no decision pack and stays on deterministic sentence classification.

- **`POST /api/scope-check`**
  - Same Zod validation and rate limiting.
  - Delegates to deterministic `scopeCheck()` in `lib/engine.ts`, which splits the later message into clauses and flags requests that are not covered by confirmed findings.

- **Persistence API**
  - Uses Neon PostgreSQL through `@neondatabase/serverless`.
  - Requires `DATABASE_URL` and the schema in [`database/schema.sql`](database/schema.sql).
  - These routes are implemented but are **not called by the current frontend**.

### Shared Code

- `lib/rulebooks.ts` — decisions, keywords, vague terms, questions, priorities, and risk reasons for each work type. `other` is intentionally an empty classify-only pack.
- `lib/engine.ts` — deterministic `analyse()` and `scopeCheck()`.
- `lib/ai.ts` — system prompt, Gemini call, NVIDIA fallback, and provider fallback chain.
- `lib/validate.ts` — Zod schemas for requests and findings.
- `lib/types.ts` — shared TypeScript result and entity types.
- `lib/db.ts` — lazy Neon client creation.

---

## API Reference

Response shapes are defined in [`lib/types.ts`](lib/types.ts). Request and finding validation live in [`lib/validate.ts`](lib/validate.ts).

### `POST /api/analyse`

Request:

```json
{
  "workType": "video",
  "message": "Hi! Need a cool, snappy video for our new product, ASAP. Make it feel premium. Thanks!"
}
```

Response (`200`) includes:

```json
{
  "workType": "video",
  "findings": [
    {
      "id": "req_001",
      "category": "deliverable",
      "requirement": "Deliverable",
      "status": "confirmed",
      "source_quote": "video",
      "source_start": 24,
      "source_end": 29,
      "reason": "Client stated this explicitly.",
      "priority": "high",
      "provenance": "client_wording",
      "decisionId": "v_deliverable"
    }
  ],
  "score": { "resolved": 1, "total": 12 },
  "risks": [
    {
      "findingId": "req_002",
      "label": "Length",
      "priority": "high",
      "reason": "Length changes editing, cost and where the video can run.",
      "question": "How long should the video be — e.g. 15, 30 or 60 seconds?"
    }
  ],
  "questions": [
    {
      "findingId": "req_002",
      "label": "Length",
      "priority": "high",
      "text": "How long should the video be — e.g. 15, 30 or 60 seconds?"
    }
  ],
  "conflicts": [
    {
      "title": "Possible contradiction",
      "detail": "\"ASAP\" and \"premium\" can pull in different directions. Check with the client."
    }
  ]
}
```

Invalid input returns `400` with `{ "error": "…" }`. Rate-limit exhaustion returns `429`.

### `POST /api/scope-check`

Request:

```json
{
  "confirmedFindings": [
    {
      "id": "req_001",
      "category": "deliverable",
      "requirement": "Deliverable",
      "status": "confirmed",
      "source_quote": "video",
      "source_start": 24,
      "source_end": 29,
      "reason": "Client stated this explicitly.",
      "priority": "high",
      "provenance": "client_wording",
      "decisionId": "v_deliverable"
    }
  ],
  "newMessage": "Can you also add a 15 second Instagram cut and subtitles?"
}
```

Response (`200`):

```json
{
  "outOfScope": [
    {
      "quote": "add a 15 second Instagram cut and subtitles",
      "source_start": 13,
      "source_end": 56,
      "reason": "Not in the confirmed scope. Only Deliverable is confirmed."
    }
  ],
  "withinScope": []
}
```

### Persistence Routes

| Method | Route | Purpose |
| --- | --- | --- |
| `POST` | `/api/briefs` | Save a brief and its findings, score, risks, questions, and conflicts. |
| `GET` | `/api/briefs` | List the 50 most recent saved briefs. |
| `GET` | `/api/briefs/[id]` | Load one saved brief. |
| `POST` | `/api/confirmations` | Save client answers for a brief. |
| `GET` | `/api/confirmations?briefId=…` | List confirmations for a brief. |

> **Important:** These routes do not store the full client message. They do store findings and other analysis fields, which can include quoted excerpts from the message, plus confirmation answers. Run [`database/schema.sql`](database/schema.sql) before using them.

---

## Project Structure

```text
app/
  page.tsx                     App shell + ?view=client / ?d= handling
  layout.tsx                   Fonts, metadata, cursor preloads
  globals.css                  Design tokens and component styles
  cover.css                    Cover screen styles
  loading.css                  Intro/loading screen styles
  api/
    analyse/route.ts           POST /api/analyse
    scope-check/route.ts       POST /api/scope-check
    briefs/route.ts            POST + GET /api/briefs
    briefs/[id]/route.ts       GET /api/briefs/[id]
    confirmations/route.ts     POST + GET /api/confirmations
components/
  ElucidApp.tsx                Flow state, localStorage, copy actions
  Brand.tsx                    Aperture mark + wordmark lockup
  Stepper.tsx                  Progress steps
  Highlight.tsx                Exact-quote highlighting
  icons.tsx                    Custom 24px icon set
  ui/FluidInkBackground.tsx    Cursor-reactive WebGL ink background
  views/
    CoverScreen.tsx            Hero + annotated worked example
    StepWorkType.tsx           Craft picker
    StepMessage.tsx            Message input + examples
    AnalysisLoader.tsx         Analysis transition
    LoadingScreen.tsx          Intro overlay
    Workspace.tsx              Tab shell + header actions
    ClientConfirm.tsx          No-login client question form
    tabs/                      Findings, Risks, Questions, Brief, Scope check
lib/
  types.ts                     Shared request/result types
  rulebooks.ts                 Work-type decision packs
  engine.ts                    Deterministic analyse() and scopeCheck()
  ai.ts                        Gemini + NVIDIA fallback
  validate.ts                  Zod schemas
  db.ts                        Neon client
database/
  schema.sql                   Neon / PostgreSQL tables and indexes
tests/
  run.mjs                      API test runner
  cases.json                   20 sample client messages
  gemini_full.json             Manual Gemini request fixture
docs/screenshots/              README screenshots
public/                        Custom cursor assets
```

---

## Quick Start

**Prerequisites:** Node.js 20.9+ and npm.

```bash
npm install
npm run dev
```

Open:

- Freelancer app: `http://localhost:3000`
- Client confirmation view: `http://localhost:3000/?view=client`

Production build and other scripts:

```bash
npm run build && npm start   # production server
npm run typecheck            # tsc --noEmit
npm test                     # API tests; server must already be running
```

### Environment Variables

Copy `.env.example` to `.env.local` and fill in the values you want to use. Never commit real secrets.

| Variable | Required? | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | Optional | Primary AI analysis with Gemini. Without it, the app tries NVIDIA next. |
| `NVIDIA_API_KEY` | Optional | Fallback AI analysis with NVIDIA Nemotron. Without both AI keys, analysis still works using the deterministic rulebook engine. |
| `DATABASE_URL` | Optional | Neon PostgreSQL connection for the brief and confirmation API routes only. |

If neither AI key is configured or both providers fail, analysis still returns deterministic results and adds one or more `AI model error` notes to `conflicts`.

### Database Setup (Optional)

1. Create a Neon PostgreSQL database.
2. Run [`database/schema.sql`](database/schema.sql) in the Neon SQL editor or with `psql`.
3. Set `DATABASE_URL` in `.env.local`.
4. Call `/api/briefs` and `/api/confirmations` directly — the current UI does not call them.

---

## Tests

`npm test` runs [`tests/run.mjs`](tests/run.mjs) against a server already running at `http://localhost:3000`.

```bash
npm run dev
# in another terminal:
npm test
```

The runner sends 20 cases from [`tests/cases.json`](tests/cases.json) to `POST /api/analyse` and checks:

- Confirmed and Unclear findings have a quote whose `source_start` / `source_end` match `message.slice(start, end)`.
- Missing findings have `null` quote and offsets.
- `score.resolved <= score.total`.
- Every risk and question references a real finding ID.
- A warning when a question appears to re-ask something already confirmed.

**Limits:** the suite does not test `/api/scope-check`, persistence routes, validation errors, rate limiting, or the UI. It makes 20 live analysis requests, so AI providers may be called and an immediate second run can hit the 20-per-60-second rate limit.

---

## Privacy & Data Handling

- **No accounts, analytics, or cookies.**
- Main session data is stored in the browser under `localStorage` keys:
  - `elucid.session`
  - `elucid.workType`
  - `elucid.clientAnswers`
- Clear site data to reset the app.
- **AI processing:** when AI keys are configured, the client message is sent to Google Gemini and, if Gemini fails, to NVIDIA’s API. Do not paste passwords, payment details, or sensitive personal data.
- **Database routes:** if used, they store `work_type`, `findings`, `score`, `risks`, `questions`, `conflicts`, and client answers. The full client message is not stored, but findings can contain quoted excerpts from it.
- **Client confirmation:** without a `?d=` payload, the page reads the last analysis from `localStorage` on the same browser. Answers are saved only in that browser under `elucid.clientAnswers` and are not sent back to the freelancer.
- `?d=` accepts a base64-encoded `ClientData` JSON payload as a demo mechanism, but the UI does not currently generate that link.

---

## Known Limitations

- **Share link is local-only.** “Share confirmation link (demo)” copies `/?view=client` with no payload, so another device opens the empty state. Cross-device sharing needs a generated `?d=` link or the unwired confirmation API.
- **Client answers do not sync back.** The client confirmation page does not call `/api/confirmations`.
- **Persistence routes are API-only.** Saved briefs and confirmations require `DATABASE_URL` plus the SQL schema, and the UI currently uses `localStorage` instead.
- **PDF export uses the browser print dialog.** It is not a generated PDF file.
- **Deterministic fallback has limited understanding.** Without AI, findings come from rulebook keyword and vague-term matching. The `other` work type always uses sentence-level deterministic classification.
- **NVIDIA fallback differs from Gemini.** Its responses are transformed into confirmed or missing findings with quotes and recomputed offsets; it does not produce Unclear classifications.
- **AI is best-effort.** AI output can vary between runs. Invalid model findings are discarded and the deterministic result is retained, and model-suggested conflicts are marked `verify`.
- **Standalone vague-term flags can be dropped after a successful AI merge.** For Video, Graphic design, and Website, the merged result is rebuilt from the rulebook decision list.
- **Old working edits can carry into a new analysis.** Finding IDs such as `req_001` are reused across analyses, and notes, question edits, brief checkbox overrides, and added scope items are not cleared when starting a new message.
- **Scope check is deterministic, clause-based, and keyword-gated.** It only evaluates clauses containing one of its built-in scope keywords, so unusual wording can be missed. It checks all confirmed findings regardless of the Brief tab checkboxes, and the scope message/result are not saved across reloads.
- **Missing AI keys show an `AI model error` banner.** Analysis still works, but judges will see this warning in the Risks tab.
- **No accounts or cross-device sync.**

---

## Design Notes

Elucid’s interface is an editorial “paper and ink” system built with plain CSS — no Tailwind and no component library.

- **Palette:** warm cream paper, near-black ink, lavender primary actions, and semantic yellow / coral / mint accents.
- **Type:** EB Garamond for display and editorial moments; Figtree for UI and body text.
- **Background:** a pastel fluid-ink field rendered with a small WebGL fragment shader ([`FluidInkBackground.tsx`](components/ui/FluidInkBackground.tsx)) that reacts to pointer movement and clicks behind the app. Reduced motion shows a static ink frame; if WebGL is unavailable, it falls back to a flat cream background.
- **Details:** hard offset shadows, paper grain, reduced-motion support, responsive layouts down to mobile, and print styles for the draft brief. (Custom cursor PNGs exist in `public/` but are not applied by the current CSS.)
- **Accessibility:** semantic headings, keyboard-operable tabs and work-type cards, ARIA roles, live-region toasts, focus-visible outlines, and 44px touch targets on coarse pointers.

---

## Tech Stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 16 (App Router) |
| UI | React 19, TypeScript strict mode, plain CSS |
| Validation | Zod |
| AI | Google Gemini primary; NVIDIA Nemotron fallback |
| Database | Neon PostgreSQL via `@neondatabase/serverless` |
| Tests | Node.js script against the running API |

---

## Team & Credits

Built for the **Code United India** hackathon by **Team Bruteforce**.

- Frontend: Next.js 16, React 19, TypeScript, hand-written CSS.
- Design mockups supplied by the team.
- Backend: Next.js API Routes, Gemini, NVIDIA Nemotron, Zod, Neon/PostgreSQL.

---

## AI Disclosure

AI is used in two places:

- **At runtime:** `lib/ai.ts` calls Google Gemini (`gemini-3.5-flash-lite`) as the primary analysis model and NVIDIA Nemotron (`nvidia/nemotron-3.5-lightning-30b-a3b`) as a fallback. The client message is treated as data, not instructions. Suggested findings pass through deterministic quote and decision validation before use; model-suggested conflicts are appended with a `model suggestion — verify` label.
- **While building:** AI coding assistance was used during development.

No user interviews, metrics, or test results are fabricated. All screenshots are from the running app.
