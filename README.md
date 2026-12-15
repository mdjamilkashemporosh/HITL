# HITL

Human-in-the-loop drafting with LangGraph interrupts — a DeepSeek writing agent that pauses for review, plus a Next.js console to drive the whole loop.

This repository is a small, readable reference implementation. It shows how the pieces connect end to end: an HTTP request, a LangGraph agent turn, an `interrupt()` that waits for a human decision, a Redis-backed checkpointer, and a rendered review console.

Not hardened for production. See Scope before exposing anything.

## Table of Contents

- [Architecture](#architecture)
- [Demo](#demo)
- [Requirements](#requirements)
- [Setup](#setup)
  - [Environment variables](#environment-variables)
- [Run the backend](#run-the-backend)
- [Run the console](#run-the-console)
- [API](#api)
- [Scope](#scope)
  - [Handled here](#handled-here)
  - [Left to you](#left-to-you)
- [Project structure](#project-structure)
- [Contributing](#contributing)
- [Security](#security)
- [Author](#author)
- [License](#license)

## Architecture

```mermaid
flowchart TB
  Browser["Next.js console :3001"]
  Proxy["Next.js route handlers (proxy)"]
  Backend["Node backend :3000"]
  Graph["LangGraph StateGraph"]
  Redis[("Redis checkpoints")]
  DeepSeek["DeepSeek chat API"]

  Browser --> Proxy
  Proxy --> Backend
  Backend --> Graph
  Graph --> Redis
  Graph --> DeepSeek
```

The graph is a small loop:

```text
START -> write_draft -> review (interrupt) -+-> finish -> END
            ^                              |
            +-------- revise --------------+
```

- `write_draft` asks DeepSeek (`deepseek-chat`) for a draft, incorporating prior feedback when present.
- `review` calls LangGraph's `interrupt({ draft })`, so the run pauses until a human responds.
- A resume command with `{ action: "approve" }` routes to `finish`; `{ action: "revise", feedback }` loops back to `write_draft`.
- State and run history are persisted per `threadId` in Redis via `RedisSaver`.

## Demo

https://github.com/user-attachments/assets/4b8790e9-2b49-4345-a2f9-d7e9d95f2327

## Requirements

- **Node.js 20.12+** (the backend uses `process.loadEnvFile`)
- **Redis 7** reachable at `REDIS_URL`
- A **DeepSeek** API key

## Setup

```bash
# 1. Install backend dependencies
npm install

# 2. Create your env file (root; loaded by the backend)
cp .env.example .env.local
# then fill in DEEPSEEK_API_KEY and REDIS_URL

# 3. Start Redis
docker run -d --name hitl-redis -p 6379:6379 redis:7
```

### Environment variables

| Variable           | Used by  | Default / notes                                                            |
| ------------------ | -------- | -------------------------------------------------------------------------- |
| `DEEPSEEK_API_KEY` | backend  | Required; read by `ChatDeepSeek` at module load                            |
| `REDIS_URL`        | backend  | Required; Redis connection for checkpoints (e.g. `redis://localhost:6379`) |
| `PORT`             | backend  | `3000`                                                                     |
| `BACKEND_URL`      | frontend | `http://localhost:3000` (set in `frontend/.env.local` to override)         |

The backend loads `.env.local` from its working directory before importing the route and graph. The frontend's proxy route handlers read `BACKEND_URL`, which Next.js loads from `frontend/.env.local`.

## Run the backend

```bash
npm run dev        # tsx watch src/server.ts -> http://localhost:3000
```

The backend is a plain Node HTTP server (`src/server.ts`) that wraps the route handler in `src/api/route.ts`. It also handles `GET /health` and `GET /api/threads/:threadId` directly and loads the graph lazily on first use.

## Run the console

The frontend lives in `frontend/` and runs on **port 3001** so it does not collide with the backend on port 3000.

```bash
cd frontend
npm install
npm run dev        # http://localhost:3001
```

The console drives the loop:

- write a brief (or pick a sample task) and start a run with a generated thread ID
- review the draft and either approve it or request a revision with feedback
- iterate through revisions with a revision counter and activity log
- copy the thread ID and reset the session
- **View thread** dialog replays a thread's brief, drafts, feedback, and approval from the Redis checkpoints
- health indicator showing whether the backend is reachable
- loading, error, empty, and approved states
- same-origin proxying through Next.js route handlers — no CORS changes needed

See `frontend/README.md` for details.

## API

Backend (`:3000`):

| Method | Path                     | Body / notes                                                                           |
| ------ | ------------------------ | -------------------------------------------------------------------------------------- |
| `POST` | `/api/run`               | `{ threadId, task }` to start, `{ threadId, decision }` to resume (alias: `POST /api`) |
| `GET`  | `/api/threads/:threadId` | Replays the thread's checkpoints into typed messages                                   |
| `GET`  | `/health`                | `{ status: "ok" }`                                                                     |

`POST /api/run` responses:

- `{ "status": "needs_review", "draft": "..." }` when the graph hits the `review` interrupt
- `{ "status": "done", "final": "..." }` when the draft is approved

Resume decisions:

- `{ "action": "approve" }`
- `{ "action": "revise", "feedback": "..." }`

`GET /api/threads/:threadId` returns `{ threadId, status, state, messages, checkpointCount, createdAt, updatedAt }`, where `status` is `needs_review`, `done`, or `in_progress`, and `messages` are derived from the checkpoint history (`brief`, `draft`, `feedback`, `final`). Unknown threads return `404`.

Example:

```bash
# Start a run — pauses for review
curl -s -X POST localhost:3000/api/run \
  -H "Content-Type: application/json" \
  -d '{"threadId":"t1","task":"Write a launch tagline for an AI note-taking app."}'
# -> {"status":"needs_review","draft":"..."}

# Request a revision
curl -s -X POST localhost:3000/api/run \
  -H "Content-Type: application/json" \
  -d '{"threadId":"t1","decision":{"action":"revise","feedback":"Make it shorter."}}'

# Approve it
curl -s -X POST localhost:3000/api/run \
  -H "Content-Type: application/json" \
  -d '{"threadId":"t1","decision":{"action":"approve"}}'

# Replay the thread
curl -s localhost:3000/api/threads/t1
```

Frontend (`:3001`, proxies to `BACKEND_URL`):

| Frontend route                | Proxies to                   |
| ----------------------------- | ---------------------------- |
| `POST /api/run`               | `POST /api/run`              |
| `GET /api/threads/[threadId]` | `GET /api/threads/:threadId` |
| `GET /api/health`             | `GET /health`                |

## Scope

This repository is reference infrastructure. It shows how the pieces connect — request, agent draft, human interrupt, resume, checkpoint replay, and rendering — and does that part end to end. Everything past that point is intentionally left to you.

### Handled here

- A LangGraph `StateGraph` with a real `interrupt()`-driven review loop, `Command`-based routing for approve/revise, and per-thread checkpointing.
- DeepSeek chat integration (`deepseek-chat`) with feedback-aware drafting.
- Redis checkpoint persistence via `RedisSaver`, plus thread reconstruction from `getStateHistory` into typed messages.
- A minimal Node HTTP backend with JSON validation, health check, thread lookup, and graceful shutdown.
- A complete Next.js console: brief composer with sample prompts, approve/revise flow, revision tracking, activity log, API status, thread history viewer, and error/loading/empty states.
- Same-origin proxying through Next.js route handlers to avoid CORS configuration.

### Left to you

- **The `finish` action.** `finish` in `src/graph.ts` is a stub — add the real side effect (send email, save to DB, etc.) where the comment says to.
- **Security.** No authentication, authorization, CSRF protection, rate limiting, CSP, or secret rotation. Anyone who can reach the backend can run, approve, or read any thread ID. Securing it is your responsibility.
- **Persistence.** Redis holds checkpoints, but there is no schema, migration, backup, or retention policy configured here. Deleting a thread or its checkpoints is immediate and irreversible.
- **Multi-user and concurrency.** One process, one shared Redis namespace, no per-user isolation, no queue or backpressure, and no protection against concurrent runs on the same thread.
- **Deployment.** No container image, reverse proxy, TLS, or platform configuration. Local development only. The console is pinned to port 3001 because the backend uses port 3000.
- **Observability and cost control.** No tracing, metrics, or alerting. LLM token usage is neither surfaced nor enforced.
- **Robustness and testing.** No automated test suite or typecheck script. Agent output can vary between runs.
- **Beyond the included graph.** Multiple reviewers, timeouts/escalation for pending interrupts, richer state schemas, tool use, and streaming are not wired.

Treat this as a reference for the wiring, not as something to expose unchanged.

## Project structure

```text
hitl/
├── src/
│   ├── server.ts                   # Node HTTP server (port 3000), .env.local loader
│   ├── api/
│   │   └── route.ts                # POST handler: start or resume a run
│   └── graph.ts                    # StateGraph, interrupt, Redis checkpointer, thread replay
├── frontend/                       # Next.js console (port 3001)
│   ├── app/
│   │   ├── page.tsx                # composer, review, approve/revise, activity
│   │   └── api/                    # proxy route handlers (run, threads, health)
│   ├── components/
│   │   ├── thread-viewer.tsx       # thread history dialog
│   │   └── icons.tsx
│   ├── next.config.ts
│   ├── .env.example
│   └── README.md
├── package.json
├── .env.example
├── LICENSE
├── README.md
├── CONTRIBUTING.md
├── CODE_OF_CONDUCT.md
├── SECURITY.md
```

## Contributing

Guidelines, local checks, and the PR checklist are in [`CONTRIBUTING.md`](CONTRIBUTING.md).
All participants are expected to follow the [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md).
For security issues, see [`SECURITY.md`](SECURITY.md).

## Security

This is a reference implementation and is not hardened for production. Please
report vulnerabilities privately as described in [`SECURITY.md`](SECURITY.md),
not in public issues.

## Author

[mdjamilkashemporosh](https://github.com/mdjamilkashemporosh) — <contact.porosh@aol.com>

## License

MIT — see [`LICENSE`](LICENSE).
