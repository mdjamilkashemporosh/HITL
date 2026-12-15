import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";

function loadLocalEnv(): void {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    // .env.local is optional; production should provide real env vars.
  }
}

async function main(): Promise<void> {
  // Must run before importing the route: graph.ts builds the DeepSeek client
  // at module load time and reads DEEPSEEK_API_KEY from the environment.
  loadLocalEnv();
  const { POST } = await import("./api/route");
  const { getThread } = await import("./graph");

  const port = Number(process.env.PORT ?? 3000);
  const app = express();

  // Keep the raw body so malformed JSON is rejected before the graph runs.
  app.use(express.text({ type: () => true, limit: "1mb" }));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.get("/api/threads/:threadId", async (req, res) => {
    const threadId = req.params.threadId;

    if (!threadId) {
      res.status(400).json({ error: "Thread ID is required" });
      return;
    }

    try {
      const thread = await getThread(threadId);
      if (!thread) {
        res.status(404).json({ error: `Thread not found: ${threadId}` });
        return;
      }
      res.json(thread);
    } catch (error) {
      console.error(`GET /api/threads/${threadId} failed:`, error);
      res.status(500).json({ error: "Could not load thread" });
    }
  });

  const handleRun = async (req: Request, res: Response): Promise<void> => {
    try {
      const rawBody = typeof req.body === "string" ? req.body : "";

      // Reject malformed JSON up front so the graph is never invoked with junk.
      if (rawBody) {
        try {
          JSON.parse(rawBody);
        } catch {
          res.status(400).json({ error: "Invalid JSON body" });
          return;
        }
      }

      const url = new URL(
        req.originalUrl,
        `http://${req.headers.host ?? "localhost"}`,
      );
      const request = new Request(url, {
        method: "POST",
        headers: {
          "content-type":
            req.headers["content-type"] ?? "application/json; charset=utf-8",
        },
        body: rawBody,
      });

      const response = await POST(request);
      res.status(response.status);
      response.headers.forEach((value, key) => {
        res.setHeader(key, value);
      });
      res.send(await response.text());
    } catch (error) {
      console.error("POST /api/run failed:", error);
      res.status(500).json({ error: "Internal server error" });
    }
  };

  app.post("/api/run", handleRun);
  app.post("/api", handleRun);

  app.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  app.use(
    (
      error: unknown,
      _req: Request,
      res: Response,
      _next: NextFunction,
    ): void => {
      if (error instanceof URIError) {
        res.status(400).json({ error: "Invalid thread ID" });
        return;
      }
      console.error("Unhandled request error:", error);
      res.status(500).json({ error: "Internal server error" });
    },
  );

  const server = app.listen(port, () => {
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
