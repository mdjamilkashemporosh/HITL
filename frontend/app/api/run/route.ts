const BACKEND_URL = process.env.BACKEND_URL ?? "http://localhost:3000";

export async function POST(request: Request): Promise<Response> {
  const body = await request.text();

  try {
    const upstream = await fetch(`${BACKEND_URL}/api/run`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(120_000),
    });

    return new Response(await upstream.text(), {
      status: upstream.status,
      headers: {
        "content-type":
          upstream.headers.get("content-type") ??
          "application/json; charset=utf-8",
      },
    });
  } catch (error) {
    console.error("Backend proxy failed:", error);
    return Response.json(
      {
        error:
          "Could not reach the backend. Is it running on the expected port?",
      },
      { status: 502 },
    );
  }
}
