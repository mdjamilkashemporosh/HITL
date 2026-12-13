import { Command } from "@langchain/langgraph";
import { getApp, toResponse } from "../graph";

export async function POST(req: Request) {
  const { threadId, task, decision } = await req.json();
  const app = await getApp();
  const config = { configurable: { thread_id: threadId } };

  // If a decision is sent, resume. Otherwise start a new run.
  const input = decision ? new Command({ resume: decision }) : { task };

  const result = await app.invoke(input, config);
  return Response.json(toResponse(result));
}
