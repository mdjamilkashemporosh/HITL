# Contributing

Thanks for taking a look at HITL. This is a small reference implementation, so
contributions that keep it readable and end-to-end runnable are the most
useful.

## Code of Conduct

By participating, you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).
Report unacceptable behavior to contact.porosh@aol.com.

## Getting started

1. Fork the repository and create a branch from `main`.
2. Set up the backend from the repo root:

   ```bash
   npm install
   cp .env.example .env.local   # then fill in DEEPSEEK_API_KEY and REDIS_URL
   docker run -d --name hitl-redis -p 6379:6379 redis:7
   npm run dev                  # http://localhost:3000
   ```

3. Set up the frontend:

   ```bash
   cd frontend
   npm install
   cp .env.example .env.local   # optional: override BACKEND_URL (default http://localhost:3000)
   npm run dev                  # http://localhost:3001
   ```

See the root [`README.md`](README.md) and [`frontend/README.md`](frontend/README.md)
for full setup and API details.

## Making changes

- Keep the scope focused and the diff minimal.
- Match the existing style: TypeScript, 2-space indentation, small dependency
  surface, no new frameworks unless the change genuinely needs one.
- Keep backend calls server-side in the `frontend/app/api/` route handlers;
  the browser should only talk to the Next.js origin.
- Do not hardcode secrets, API keys, or personal data.
- Update the README or frontend README if you change routes, env vars, or
  behavior.

## Checks

There is no automated test suite yet. Before opening a pull request, run:

```bash
# Root type-check (if you have tsc available)
npx tsc --noEmit

# Frontend
cd frontend
npm run lint
npm run build
```

Smoke-test the full loop manually: start a run, request a revision, approve,
and load the thread in the thread viewer.

## Reporting bugs and requesting features

Open an issue with:

- What you expected to happen and what actually happened
- Steps to reproduce (request payloads, thread IDs if helpful)
- Relevant logs or errors, with secrets removed
- Node, Redis, and browser versions when relevant

## Security

Do not report security vulnerabilities in public issues. See
[`SECURITY.md`](SECURITY.md).

## Pull requests

- Describe the change and why it is needed.
- Link the related issue if one exists.
- Note any behavior or API changes.
- Confirm which checks you ran.
- Keep commits focused; squash fixups if you can.

By contributing, you agree that your contributions are licensed under the
project's [MIT License](LICENSE).
