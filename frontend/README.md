# HITL Studio — Frontend

A polished Next.js workspace for the human-in-the-loop drafting backend in the repository root.

This app is the client half of the reference implementation: describe a task, review the model's draft, request revisions with feedback, approve the result, and replay any thread from Redis checkpoints. It talks to the backend through its own route handlers, so there is no CORS setup and no API keys in the browser.

Not hardened for production. See Scope before exposing anything.

## Table of Contents

- [Architecture](#architecture)
- [Features](#features)
- [Requirements](#requirements)
- [Setup](#setup)
  - [Environment variables](#environment-variables)
- [How it connects](#how-it-connects)
- [Scripts](#scripts)
- [Project structure](#project-structure)
- [Scope](#scope)
  - [Handled here](#handled-here)
  - [Left to you](#left-to-you)
- [Contributing](#contributing)
- [Author](#author)
- [License](#license)

## Architecture

```mermaid
flowchart LR
  Browser["Browser"]
  Page["app/page.tsx (client UI)"]
  Viewer["components/thread-viewer.tsx"]
  Proxy["Next.js route handlers (/api/*)"]
  Backend["HITL backend :3000"]
  Redis[("Redis checkpoints")]

  Browser --> Page
  Page --> Viewer
  Page --> Proxy
  Viewer --> Proxy
  Proxy --> Backend
  Backend --> Redis
```

All backend calls are made server-side by route handlers under `app/api/`, which forward to `BACKEND_URL` (default `http://localhost:3000`). The browser only ever talks to the Next.js origin.

## Features

- **Brief composer** with sample tasks and a `Cmd/Ctrl + Enter` shortcut to start a run.
- **Review loop**: approve the draft, or open the feedback box and request a revision.
- **Progress tracking**: phase badge (Ready, Drafting, Review, Revising, Approving, Done), revision count, word counts, and an activity log.
- **Thread IDs**: generated as `hitl-<8 hex>` per run, shown in the header, and copyable to the clipboard.
- **Thread viewer dialog** (`View thread`): enter any thread ID to replay its brief, drafts, feedback, and approval from the checkpoint history, with status, timestamps, and checkpoint count.
- **API status indicator** that pings the backend every 20 seconds through the proxy.
- **States**: loading, empty, error (with dismiss), approved, and reset (`New brief`).
- **Presentation**: dark Tailwind v4 UI, responsive layout, focus rings, and screen-reader labels.
- **Keyboard and dialog affordances**: `Escape` closes the thread viewer, focus moves to the dialog input, and body scroll locks while open.

## Requirements

- **Node.js 20.12+**
- The backend running at `BACKEND_URL` — see the root `README.md`

## Setup

```bash
# 1. Start the backend first (from the repo root)
npm run dev        # http://localhost:3000

# 2. Install and run the console
cd frontend
npm install
npm run dev        # http://localhost:3001
```

The dev server uses port **3001** because the backend owns port 3000.

### Environment variables

| Variable      | Used by              | Default / notes         |
| ------------- | -------------------- | ----------------------- |
| `BACKEND_URL` | proxy route handlers | `http://localhost:3000` |

To point the console at another backend, copy the example env file and edit it:

```bash
cp .env.example .env.local
```

```bash
BACKEND_URL=http://localhost:8080
```

Next.js loads `.env.local` automatically in this directory.

## How it connects

The browser calls the frontend's own route handlers, which proxy to the backend:

| Frontend route                | Proxies to                   | Timeout | Notes                                                               |
| ----------------------------- | ---------------------------- | ------- | ------------------------------------------------------------------- |
| `POST /api/run`               | `POST /api/run`              | 120s    | Forwards the JSON body; returns `502` if the backend is unreachable |
| `GET /api/threads/[threadId]` | `GET /api/threads/:threadId` | 15s     | URL-encodes the thread ID; returns `400` if empty                   |
| `GET /api/health`             | `GET /health`                | 4s      | Returns `503 { status: "offline" }` when the backend is down        |

The backend contract is:

- `POST /api/run` with `{ threadId, task }` → `{ status: "needs_review", draft }`
- `POST /api/run` with `{ threadId, decision: { action: "approve" } }` → `{ status: "done", final }`
- `POST /api/run` with `{ threadId, decision: { action: "revise", feedback } }` → `{ status: "needs_review", draft }`
- `GET /api/threads/:threadId` → `{ threadId, status, state, messages, checkpointCount, createdAt, updatedAt }`

## Scripts

```bash
npm run dev     # dev server on :3001
npm run build   # production build
npm start       # production server on :3001
npm run lint    # eslint
```

## Project structure

```text
frontend/
├── app/
│   ├── layout.tsx                  # metadata, fonts, base theme
│   ├── page.tsx                    # composer, review loop, activity, API status
│   ├── globals.css                 # Tailwind v4 theme and animations
│   └── api/
│       ├── run/route.ts            # proxy -> POST /api/run
│       ├── threads/[threadId]/route.ts  # proxy -> GET /api/threads/:threadId
│       └── health/route.ts         # proxy -> GET /health
├── components/
│   ├── thread-viewer.tsx           # thread history dialog
│   └── icons.tsx                   # inline SVG icons
├── public/                         # static assets
├── next.config.ts                  # Next.js config (Turbopack CSS, cacheComponents)
├── .env.example                    # sample BACKEND_URL
├── eslint.config.mjs
├── tsconfig.json
├── package.json
└── README.md
```

## Scope

This console is reference UI for the backend in the repository root. It demonstrates the complete human-in-the-loop path — brief, draft, review, revise, approve, replay — and leaves production concerns to you.

### Handled here

- Full client-side flow for starting a run, approving, requesting revisions, and resetting.
- Server-side proxying for all backend calls, keeping the browser same-origin.
- Thread replay dialog backed by the backend's checkpoint history.
- API health indicator, loading skeletons, empty states, and error handling on every request.
- Accessible dialog behavior (`aria-modal`, focus, `Escape`), responsive layout, and keyboard shortcut for starting a run.
- Sample prompts and client-side validation to prevent empty briefs and overlapping requests.

### Left to you

- **Security.** No authentication, authorization, CSRF protection, CSP, or rate limiting. The proxy forwards whatever reaches `/api/run`, and the backend trusts thread IDs. Adding auth or access control is your responsibility.
- **Persistence.** Thread IDs and the current session live only in React state and are lost on reload; there is no `localStorage` or URL persistence, and no list of recent threads.
- **Multi-user and concurrency.** No user identity, tenant isolation, or per-user history view. The UI disables actions while busy, but it does not guard against other clients using the same thread ID.
- **Deployment.** No container image, reverse proxy, TLS, or platform configuration; local development uses port 3001 and assumes the backend is on `http://localhost:3000`. The Next.js config enables experimental `cacheComponents`, `partialPrefetching`, and `agentFeedback` flags.
- **Observability.** No tracing, metrics, or error reporting beyond console logs in the proxy handlers.
- **Testing.** No automated test suite; validation is manual plus `npm run lint` and `npm run build`.
- **Beyond the included UI.** Streaming drafts, rich-text editing, diffing revisions, multiple reviewers, and persisted settings are not wired.

Treat this as a reference for the wiring, not as something to expose unchanged.

## Contributing

Run `npm run lint` and `npm run build` before opening a PR, and keep server-side data access in the `app/api/` proxy handlers rather than calling the backend from the browser.

Project-wide guidelines are in [`../CONTRIBUTING.md`](../CONTRIBUTING.md), and all participants are expected to follow the [`../CODE_OF_CONDUCT.md`](../CODE_OF_CONDUCT.md). Report security issues privately per [`../SECURITY.md`](../SECURITY.md).

## Author

[mdjamilkashemporosh](https://github.com/mdjamilkashemporosh) — <contact.porosh@aol.com>

## License

MIT — see [`../LICENSE`](../LICENSE).
