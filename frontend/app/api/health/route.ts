const BACKEND_URL = process.env.BACKEND_URL ?? "http://localhost:3000";

export async function GET(): Promise<Response> {
  try {
    const upstream = await fetch(`${BACKEND_URL}/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(4_000),
    });

    const body = await upstream.text();
    return new Response(body || JSON.stringify({ status: "ok" }), {
      status: upstream.status,
      headers: { "content-type": "application/json; charset=utf-8" },
    });
  } catch {
    return Response.json({ status: "offline" }, { status: 503 });
  }
}
