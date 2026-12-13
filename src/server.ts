import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";

function loadLocalEnv(): void {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    // .env.local is optional; production should provide real env vars.
  }
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

async function main(): Promise<void> {
  // Must run before importing the route: graph.ts builds the DeepSeek client
  // at module load time and reads DEEPSEEK_API_KEY from the environment.
  loadLocalEnv();
  const { POST } = await import("./api/route");
  const { getThread } = await import("./graph");

  const port = Number(process.env.PORT ?? 3000);

  const server = createServer(async (req, res) => {
    const url = new URL(
      req.url ?? "/",
      `http://${req.headers.host ?? "localhost"}`,
    );

    if (req.method === "GET" && url.pathname === "/health") {
      sendJson(res, 200, { status: "ok" });
      return;
    }

    const threadMatch = url.pathname.match(/^\/api\/threads\/([^/]+)$/);
    if (req.method === "GET" && threadMatch) {
      let threadId: string;
      try {
        threadId = decodeURIComponent(threadMatch[1]);
      } catch {
        sendJson(res, 400, { error: "Invalid thread ID" });
        return;
      }

      if (!threadId) {
        sendJson(res, 400, { error: "Thread ID is required" });
        return;
      }

      try {
        const thread = await getThread(threadId);
        if (!thread) {
          sendJson(res, 404, { error: `Thread not found: ${threadId}` });
          return;
        }
        sendJson(res, 200, thread);
      } catch (error) {
        console.error(`GET /api/threads/${threadId} failed:`, error);
        sendJson(res, 500, { error: "Could not load thread" });
      }
      return;
    }

    if (
      req.method === "POST" &&
      (url.pathname === "/api/run" || url.pathname === "/api")
    ) {
      try {
        const rawBody = await readBody(req);

        // Reject malformed JSON up front so the graph is never invoked with junk.
        if (rawBody) {
          try {
            JSON.parse(rawBody);
          } catch {
            sendJson(res, 400, { error: "Invalid JSON body" });
            return;
          }
        }

        const request = new Request(url, {
          method: "POST",
          headers: {
            "content-type":
              req.headers["content-type"] ?? "application/json; charset=utf-8",
          },
          body: rawBody,
        });

        const response = await POST(request);
        res.writeHead(response.status, Object.fromEntries(response.headers));
        res.end(await response.text());
      } catch (error) {
        console.error("POST /api/run failed:", error);
        sendJson(res, 500, { error: "Internal server error" });
      }
      return;
    }

    sendJson(res, 404, { error: "Not found" });
  });

  server.listen(port, () => {
    console.log(`HITL backend listening on http://localhost:${port}`);
    console.log(`  POST /api/run  - start or resume a run (alias: POST /api)`);
    console.log(`  GET  /api/threads/:threadId - read a thread's conversation`);
    console.log(`  GET  /health   - health check`);
  });

  const shutdown = (signal: string): void => {
    console.log(`\n${signal} received, shutting down...`);
    server.close(() => process.exit(0));
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((error) => {
  console.error("Failed to start server:", error);
  process.exit(1);
});
