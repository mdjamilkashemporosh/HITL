# HITL Studio — Frontend

A polished Next.js workspace for the human-in-the-loop drafting backend in the
repository root.

## Prerequisites

Start the backend first (from the repo root):

```bash
npm run dev   # http://localhost:3000
```

## Run the frontend

```bash
npm install
npm run dev   # http://localhost:3001
```

The dev server uses port **3001** because the backend owns port 3000.

## How it connects

The browser calls the frontend's own route handlers, which proxy to the backend,
so there is no CORS setup needed:

| Frontend route                | Proxies to                   |
| ----------------------------- | ---------------------------- |
| `POST /api/run`               | `POST /api/run`              |
| `GET /api/threads/[threadId]` | `GET /api/threads/:threadId` |
| `GET /api/health`             | `GET /health`                |

Point the proxy at a different backend with `BACKEND_URL`:

```bash
BACKEND_URL=http://localhost:8080 npm run dev
```

Create `.env.local` in this directory if you want it persisted:

```bash
BACKEND_URL=http://localhost:8080
```

## Viewing a conversation

Click **View thread** in the header (or the history icon beside the thread ID)
and enter a thread ID to replay its brief, drafts, feedback, revisions, and
approval. Threads are read from the LangGraph checkpointer in Redis.

## Scripts

```bash
npm run dev     # dev server on :3001
npm run build   # production build
npm start       # production server on :3001
npm run lint    # eslint
```
