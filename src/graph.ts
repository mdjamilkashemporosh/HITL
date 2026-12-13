import {
  StateGraph,
  Annotation,
  START,
  END,
  interrupt,
  Command,
} from "@langchain/langgraph";
import { RedisSaver } from "@langchain/langgraph-checkpoint-redis";
import { ChatDeepSeek } from "@langchain/deepseek";

const llm = new ChatDeepSeek({ model: "deepseek-chat" });

const State = Annotation.Root({
  task: Annotation<string>(),
  draft: Annotation<string>(),
  feedback: Annotation<string>(),
  final: Annotation<string>(),
});

async function draft(state: typeof State.State) {
  const prompt = state.feedback
    ? `Task: ${state.task}\nPrevious draft: ${state.draft}\nFeedback: ${state.feedback}\nWrite an improved draft.`
    : `Task: ${state.task}\nWrite a draft.`;
  const res = await llm.invoke(prompt);
  return { draft: res.content as string, feedback: "" };
}

function review(state: typeof State.State) {
  // Pauses here until the human responds
  const decision = interrupt({ draft: state.draft }) as
    { action: "approve" } | { action: "revise"; feedback: string };

  if (decision.action === "approve") {
    return new Command({ goto: "finish", update: { final: state.draft } });
  }
  return new Command({
    goto: "write_draft",
    update: { feedback: decision.feedback },
  });
}

function finish(state: typeof State.State) {
  // do the real action here (send email, save to DB...)
  return { final: state.final };
}

let appPromise: Promise<any> | null = null;

export function getApp() {
  appPromise ??= RedisSaver.fromUrl(process.env.REDIS_URL!).then(
    (checkpointer) =>
      new StateGraph(State)
        .addNode("write_draft", draft)
        .addNode("review", review, { ends: ["finish", "write_draft"] })
        .addNode("finish", finish)
        .addEdge(START, "write_draft")
        .addEdge("write_draft", "review")
        .addEdge("finish", END)
        .compile({ checkpointer }),
  );
  return appPromise;
}

export function toResponse(result: any) {
  const pending = result.__interrupt__?.[0]?.value;
  return pending
    ? { status: "needs_review", draft: pending.draft }
    : { status: "done", final: result.final };
}

type ThreadValues = {
  task?: string;
  draft?: string;
  feedback?: string;
  final?: string;
};

export type ThreadMessage = {
  role: "human" | "assistant";
  kind: "brief" | "draft" | "feedback" | "final";
  content: string;
  at?: string;
};

export type ThreadResponse = {
  threadId: string;
  status: "needs_review" | "done" | "in_progress";
  state: ThreadValues;
  messages: ThreadMessage[];
  checkpointCount: number;
  createdAt?: string;
  updatedAt?: string;
};

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export async function getThread(
  threadId: string,
): Promise<ThreadResponse | null> {
  const app = await getApp();
  const config = { configurable: { thread_id: threadId } };

  let latest: any;
  try {
    latest = await app.getState(config);
  } catch {
    return null;
  }

  const latestValues = (latest?.values ?? {}) as Record<string, unknown>;
  const checkpointId = latest?.config?.configurable?.checkpoint_id;
  if (!checkpointId && Object.keys(latestValues).length === 0) {
    return null;
  }

  const snapshots: any[] = [];
  try {
    for await (const snapshot of app.getStateHistory(config)) {
      snapshots.push(snapshot);
    }
  } catch {
    // Fall back to the latest snapshot if history is unavailable.
  }

  // getStateHistory yields newest first; replay chronologically.
  snapshots.reverse();
  if (snapshots.length === 0) snapshots.push(latest);

  const messages: ThreadMessage[] = [];
  let lastTask = "";
  let lastDraft = "";
  let lastFeedback = "";
  let lastFinal = "";

  for (const snapshot of snapshots) {
    const values = (snapshot?.values ?? {}) as Record<string, unknown>;
    const at = snapshot?.createdAt;
    const task = text(values.task);
    const draft = text(values.draft);
    const feedback = text(values.feedback);
    const final = text(values.final);

    if (task !== lastTask) {
      if (task)
        messages.push({ role: "human", kind: "brief", content: task, at });
      lastTask = task;
    }
    if (draft !== lastDraft) {
      if (draft) {
        messages.push({ role: "assistant", kind: "draft", content: draft, at });
      }
      lastDraft = draft;
    }
    if (feedback !== lastFeedback) {
      if (feedback) {
        messages.push({
          role: "human",
          kind: "feedback",
          content: feedback,
          at,
        });
      }
      lastFeedback = feedback;
    }
    if (final !== lastFinal) {
      if (final) {
        messages.push({ role: "assistant", kind: "final", content: final, at });
      }
      lastFinal = final;
    }
  }

  const values: ThreadValues = {
    task: text(latestValues.task) || undefined,
    draft: text(latestValues.draft) || undefined,
    feedback: text(latestValues.feedback) || undefined,
    final: text(latestValues.final) || undefined,
  };

  const interrupted = (latest?.tasks ?? []).some(
    (task: any) => (task?.interrupts ?? []).length > 0,
  );
  const next: string[] = Array.isArray(latest?.next) ? latest.next : [];

  const status: ThreadResponse["status"] = values.final
    ? "done"
    : interrupted || next.includes("review")
      ? "needs_review"
      : "in_progress";

  return {
    threadId,
    status,
    state: values,
    messages,
    checkpointCount: snapshots.length,
    createdAt: snapshots[0]?.createdAt,
    updatedAt: latest?.createdAt ?? snapshots[snapshots.length - 1]?.createdAt,
  };
}
