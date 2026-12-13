const BACKEND_URL = process.env.BACKEND_URL ?? "http://localhost:3000";

export async function GET(
  _request: Request,
  context: RouteContext<"/api/threads/[threadId]">,
): Promise<Response> {
  const { threadId } = await context.params;

  if (!threadId) {
    return Response.json({ error: "Thread ID is required" }, { status: 400 });
  }

  try {
    const upstream = await fetch(
      `${BACKEND_URL}/api/threads/${encodeURIComponent(threadId)}`,
      {
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      },
    );

    return new Response(await upstream.text(), {
      status: upstream.status,
      headers: {
        "content-type":
          upstream.headers.get("content-type") ??
          "application/json; charset=utf-8",
      },
    });
  } catch (error) {
    console.error("Thread proxy failed:", error);
    return Response.json(
      {
        error:
          "Could not reach the backend. Is it running on the expected port?",
      },
      { status: 502 },
    );
  }
}
