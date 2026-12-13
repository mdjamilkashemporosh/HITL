"use client";

import { useEffect, useRef, useState } from "react";
import {
  Activity,
  Alert,
  ArrowRight,
  Check,
  Copy,
  History,
  LogoMark,
  Pencil,
  Refresh,
  Sparkles,
  Spinner,
} from "@/components/icons";
import { ThreadViewer } from "@/components/thread-viewer";

type Phase = "idle" | "drafting" | "review" | "revising" | "approving" | "done";

type RunResponse =
  { status: "needs_review"; draft: string } | { status: "done"; final: string };

type Tone = "neutral" | "accent" | "warning" | "success" | "danger";

type ActivityEntry = {
  id: string;
  tone: Tone;
  title: string;
  detail?: string;
  time: string;
};

const SAMPLE_TASKS = [
  {
    label: "Launch tagline",
    text: "Write a sharp launch tagline for an AI note-taking app called Recall, aimed at busy founders.",
  },
  {
    label: "Cold email",
    text: "Write a 90-word cold email introducing a human-in-the-loop code review tool to engineering managers.",
  },
  {
    label: "Product blurb",
    text: "Write a warm, three-sentence product blurb for a smart water bottle that tracks hydration.",
  },
  {
    label: "Release note",
    text: "Draft a short release note announcing scheduled reports in our analytics dashboard.",
  },
];

const STATUS: Record<
  Phase,
  { label: string; className: string; dot: string; working?: boolean }
> = {
  idle: {
    label: "Ready",
    className: "border-white/10 bg-white/[0.03] text-zinc-400",
    dot: "bg-zinc-500",
  },
  drafting: {
    label: "Drafting",
    className: "border-amber-300/20 bg-amber-300/[0.06] text-amber-200",
    dot: "bg-amber-300",
    working: true,
  },
  review: {
    label: "Needs review",
    className: "border-orange-300/20 bg-orange-300/[0.06] text-orange-200",
    dot: "bg-orange-300",
  },
  revising: {
    label: "Revising",
    className: "border-amber-300/20 bg-amber-300/[0.06] text-amber-200",
    dot: "bg-amber-300",
    working: true,
  },
  approving: {
    label: "Finishing",
    className: "border-amber-300/20 bg-amber-300/[0.06] text-amber-200",
    dot: "bg-amber-300",
    working: true,
  },
  done: {
    label: "Approved",
    className: "border-emerald-300/20 bg-emerald-300/[0.06] text-emerald-200",
    dot: "bg-emerald-300",
  },
};

const STEPS = [
  { title: "Brief", description: "Describe the task" },
  { title: "Draft", description: "DeepSeek writes" },
  { title: "Review", description: "You decide" },
  { title: "Finish", description: "Approve and ship" },
];

const RANK: Record<Phase, number> = {
  idle: 0,
  drafting: 1,
  review: 2,
  revising: 2,
  approving: 3,
  done: 3,
};

const TONE_DOT: Record<Tone, string> = {
  neutral: "bg-zinc-500",
  accent: "bg-orange-400",
  warning: "bg-amber-400",
  success: "bg-emerald-400",
  danger: "bg-rose-400",
};

function newThreadId(): string {
  return `hitl-${crypto.randomUUID().slice(0, 8)}`;
}

function countWords(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

function timestamp(): string {
  return new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function truncate(text: string, max = 88): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

async function postRun(payload: unknown): Promise<RunResponse> {
  const response = await fetch("/api/run", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });

  const raw = await response.text();
  let data: unknown = null;

  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    // Fall through to error handling below.
  }

  if (!response.ok) {
    const message =
      data &&
      typeof data === "object" &&
      "error" in data &&
      typeof (data as { error?: unknown }).error === "string"
        ? (data as { error: string }).error
        : `Request failed (${response.status})`;
    throw new Error(message);
  }

  if (!data || typeof data !== "object" || !("status" in data)) {
    throw new Error("The workflow returned an unexpected response.");
  }

  return data as RunResponse;
}

export default function Home() {
  const [task, setTask] = useState("");
  const [threadId, setThreadId] = useState("");
  const [draft, setDraft] = useState("");
  const [finalText, setFinalText] = useState("");
  const [feedback, setFeedback] = useState("");
  const [showFeedback, setShowFeedback] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [revisions, setRevisions] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [events, setEvents] = useState<ActivityEntry[]>([]);
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const [copied, setCopied] = useState(false);
  const [threadViewerOpen, setThreadViewerOpen] = useState(false);

  const taskRef = useRef<HTMLTextAreaElement>(null);
  const feedbackRef = useRef<HTMLTextAreaElement>(null);

  const busy =
    phase === "drafting" || phase === "revising" || phase === "approving";
  const canStart = task.trim().length > 0 && !busy && phase !== "review";
  const status = STATUS[phase];

  function addEvent(entry: Omit<ActivityEntry, "id" | "time">) {
    setEvents((previous) =>
      [
        { ...entry, id: crypto.randomUUID(), time: timestamp() },
        ...previous,
      ].slice(0, 6),
    );
  }

  useEffect(() => {
    let active = true;

    async function checkApi() {
      try {
        const response = await fetch("/api/health", { cache: "no-store" });
        if (active) setApiOnline(response.ok);
      } catch {
        if (active) setApiOnline(false);
      }
    }

    checkApi();
    const interval = window.setInterval(checkApi, 20_000);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    if (showFeedback) feedbackRef.current?.focus();
  }, [showFeedback]);

  async function startRun() {
    const trimmed = task.trim();
    if (!trimmed || busy || phase === "review") return;

    const startsNewThread = !threadId || phase === "done";
    const id = startsNewThread ? newThreadId() : threadId;

    setThreadId(id);
    setError(null);
    setDraft("");
    setFinalText("");
    setFeedback("");
    setShowFeedback(false);
    setPhase("drafting");

    if (startsNewThread) {
      setRevisions(0);
      setEvents([]);
    }

    addEvent({
      tone: "accent",
      title: "Brief submitted",
      detail: truncate(trimmed),
    });

    try {
      const result = await postRun({ threadId: id, task: trimmed });

      if (result.status === "needs_review") {
        setDraft(result.draft);
        setPhase("review");
        addEvent({
          tone: "neutral",
          title: "First draft ready",
          detail: `${countWords(result.draft)} words`,
        });
      } else {
        setFinalText(result.final);
        setPhase("done");
        addEvent({ tone: "success", title: "Approved on first pass" });
      }
    } catch (cause) {
      setThreadId("");
      setPhase("idle");
      setError(
        cause instanceof Error
          ? cause.message
          : "Something went wrong while drafting.",
      );
      addEvent({
        tone: "danger",
        title: "Run failed",
        detail: cause instanceof Error ? cause.message : undefined,
      });
    }
  }

  async function approve() {
    if (!threadId || busy) return;

    setError(null);
    setPhase("approving");

    try {
      const result = await postRun({
        threadId,
        decision: { action: "approve" },
      });

      if (result.status === "done") {
        setFinalText(result.final);
        setPhase("done");
        addEvent({ tone: "success", title: "Draft approved" });
      } else {
        setDraft(result.draft);
        setPhase("review");
      }
    } catch (cause) {
      setPhase("review");
      setError(
        cause instanceof Error ? cause.message : "Could not approve the draft.",
      );
      addEvent({
        tone: "danger",
        title: "Approval failed",
        detail: cause instanceof Error ? cause.message : undefined,
      });
    }
  }

  async function requestRevision() {
    const note = feedback.trim();
    if (!note || !threadId || busy) return;

    setError(null);
    setPhase("revising");
    setShowFeedback(false);

    addEvent({
      tone: "warning",
      title: "Revision requested",
      detail: truncate(note),
    });

    try {
      const result = await postRun({
        threadId,
        decision: { action: "revise", feedback: note },
      });

      if (result.status === "needs_review") {
        setDraft(result.draft);
        setRevisions((count) => count + 1);
        setFeedback("");
        setPhase("review");
        addEvent({
          tone: "neutral",
          title: `Draft ${revisions + 2} ready`,
          detail: `${countWords(result.draft)} words`,
        });
      } else {
        setFinalText(result.final);
        setPhase("done");
        addEvent({ tone: "success", title: "Draft approved" });
      }
    } catch (cause) {
      setPhase("review");
      setShowFeedback(true);
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not send your feedback.",
      );
      addEvent({
        tone: "danger",
        title: "Revision failed",
        detail: cause instanceof Error ? cause.message : undefined,
      });
    }
  }

  function reset() {
    if (busy) return;
    setTask("");
    setThreadId("");
    setDraft("");
    setFinalText("");
    setFeedback("");
    setShowFeedback(false);
    setPhase("idle");
    setRevisions(0);
    setError(null);
    setEvents([]);
    setCopied(false);
    taskRef.current?.focus();
  }

  async function copyThreadId() {
    if (!threadId) return;

    try {
      await navigator.clipboard.writeText(threadId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1_800);
    } catch {
      setError("Could not copy the thread ID to your clipboard.");
    }
  }

  const activeStep = RANK[phase];
  const stepState = (index: number) => {
    if (phase === "done") return "done";
    if (index < activeStep) return "done";
    if (index === activeStep) return "active";
    return "pending";
  };

  return (
    <div className="relative min-h-dvh overflow-x-clip bg-[#0b0a07] text-zinc-100">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0">
        <div className="absolute -top-44 left-1/2 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-yellow-500/[0.12] blur-[140px]" />
        <div className="absolute right-[-12%] top-1/3 h-[420px] w-[460px] rounded-full bg-orange-500/[0.07] blur-[130px]" />
        <div className="absolute bottom-[-24%] left-[-12%] h-[440px] w-[560px] rounded-full bg-amber-600/[0.06] blur-[130px]" />
        <div className="absolute inset-0 [background-image:linear-gradient(to_right,rgba(255,255,255,0.035)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.035)_1px,transparent_1px)] [background-size:72px_72px] [mask-image:radial-gradient(ellipse_at_center,black,transparent_76%)]" />
      </div>

      <div className="relative flex min-h-dvh w-full flex-col px-4 sm:px-6 lg:px-8 2xl:px-10">
        <header className="flex flex-col gap-5 py-7 sm:flex-row sm:items-center sm:justify-between lg:py-9">
          <div className="flex items-center gap-3.5">
            <LogoMark className="h-11 w-11 shrink-0" />
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[17px] font-semibold tracking-tight text-zinc-100">
                  HITL Studio
                </span>
                <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-400">
                  v1.0
                </span>
              </div>
              <p className="mt-1 text-[13px] text-zinc-500">
                Human-in-the-loop drafting workspace
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <ApiStatus online={apiOnline} />
            <button
              type="button"
              onClick={() => setThreadViewerOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-4 py-2 text-[12px] font-medium text-zinc-300 transition hover:border-white/20 hover:bg-white/[0.06] hover:text-white"
            >
              <History className="h-3.5 w-3.5" />
              View thread
            </button>
            <button
              type="button"
              onClick={reset}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-4 py-2 text-[12px] font-medium text-zinc-300 transition hover:border-white/20 hover:bg-white/[0.06] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Refresh className="h-3.5 w-3.5" />
              New brief
            </button>
          </div>
        </header>

        <main className="grid flex-1 items-start gap-5 pb-4 lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)] lg:gap-6 2xl:gap-8">
          <div className="flex flex-col gap-5">
            <section className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-[#141109]/80 p-5 shadow-[0_30px_90px_-40px_rgba(0,0,0,0.95)] backdrop-blur-xl sm:p-7 lg:p-8">
              <div
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-px bg-linear-to-r from-transparent via-amber-400/50 to-transparent"
              />

              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
                    01 · Brief
                  </p>
                  <h1 className="mt-2 text-[22px] font-semibold tracking-tight text-zinc-100">
                    What should we draft?
                  </h1>
                </div>
                <span className="rounded-lg border border-white/[0.07] bg-white/[0.03] px-2.5 py-1 font-mono text-[11px] text-zinc-500">
                  DeepSeek
                </span>
              </div>

              <label htmlFor="task" className="sr-only">
                Task brief
              </label>
              <textarea
                id="task"
                ref={taskRef}
                value={task}
                onChange={(event) => setTask(event.target.value)}
                onKeyDown={(event) => {
                  if (
                    (event.metaKey || event.ctrlKey) &&
                    event.key === "Enter"
                  ) {
                    event.preventDefault();
                    void startRun();
                  }
                }}
                placeholder="Describe the task, audience, tone, and anything the draft must include…"
                className="mt-4 min-h-[200px] w-full resize-none rounded-2xl border border-white/[0.08] bg-black/30 p-5 text-[16px] leading-[1.7] text-zinc-100 outline-none transition placeholder:text-zinc-600 focus:border-amber-400/40 focus:bg-black/40 focus:ring-4 focus:ring-amber-400/[0.07]"
              />

              <div className="mt-3.5 flex flex-wrap gap-2">
                {SAMPLE_TASKS.map((sample) => (
                  <button
                    key={sample.label}
                    type="button"
                    onClick={() => {
                      setTask(sample.text);
                      taskRef.current?.focus();
                    }}
                    disabled={busy}
                    className="rounded-full border border-white/[0.07] bg-white/[0.02] px-3 py-1.5 text-[12px] text-zinc-400 transition hover:border-amber-400/25 hover:bg-amber-400/[0.06] hover:text-amber-200 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {sample.label}
                  </button>
                ))}
              </div>

              <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-3">
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-600">
                    Thread
                  </p>
                  <p className="mt-0.5 truncate font-mono text-[12px] text-zinc-400">
                    {threadId || "generated on first run"}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {threadId && (
                    <button
                      type="button"
                      onClick={() => setThreadViewerOpen(true)}
                      aria-label="View thread conversation history"
                      title="View conversation"
                      className="inline-flex items-center justify-center rounded-lg border border-white/[0.07] bg-white/[0.03] p-2 text-zinc-400 transition hover:border-white/15 hover:text-zinc-200"
                    >
                      <History className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={copyThreadId}
                    disabled={!threadId}
                    aria-label="Copy thread ID"
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/[0.07] bg-white/[0.03] px-2.5 py-2 text-[11px] font-medium text-zinc-400 transition hover:border-white/15 hover:text-zinc-200 disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    {copied ? (
                      <Check className="h-3 w-3 text-amber-300" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void startRun()}
                disabled={!canStart}
                className="group mt-5 flex h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-linear-to-b from-yellow-300 to-amber-400 text-[15px] font-semibold text-amber-950 shadow-[0_12px_30px_-12px_rgba(250,204,21,0.55)] transition hover:from-yellow-200 hover:to-amber-300 disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none"
              >
                {busy ? (
                  <Spinner className="h-4 w-4" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                {phase === "drafting"
                  ? "Drafting…"
                  : phase === "done"
                    ? "Start a new draft"
                    : "Generate first draft"}
                {!busy && (
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                )}
              </button>

              <div className="mt-3.5 flex items-center justify-between text-[11px] text-zinc-600">
                <span>
                  {phase === "review"
                    ? "Finish the current review to start another."
                    : "Workflow pauses before anything is final."}
                </span>
                <span className="hidden items-center gap-1 sm:flex">
                  <kbd className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-zinc-500">
                    ⌘/Ctrl
                  </kbd>
                  <span>+</span>
                  <kbd className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-zinc-500">
                    ↵
                  </kbd>
                </span>
              </div>
            </section>

            <section className="rounded-3xl border border-white/[0.07] bg-[#110f09]/70 p-5 backdrop-blur-xl sm:p-6">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
                  Pipeline
                </p>
                <span className="font-mono text-[10px] text-zinc-600">
                  LangGraph · Redis
                </span>
              </div>

              <ol className="mt-4 space-y-0">
                {STEPS.map((step, index) => {
                  const state = stepState(index);
                  const last = index === STEPS.length - 1;

                  return (
                    <li key={step.title} className="flex gap-3">
                      <div className="flex flex-col items-center">
                        <span
                          className={
                            state === "done"
                              ? "flex h-6 w-6 items-center justify-center rounded-full border border-emerald-400/40 bg-emerald-400/15 text-emerald-300"
                              : state === "active"
                                ? "flex h-6 w-6 items-center justify-center rounded-full border border-amber-300/50 bg-amber-300/15 text-amber-200"
                                : "flex h-6 w-6 items-center justify-center rounded-full border border-white/10 bg-white/[0.03] text-zinc-600"
                          }
                        >
                          {state === "done" ? (
                            <Check className="h-3 w-3" />
                          ) : (
                            <span className="font-mono text-[10px]">
                              {index + 1}
                            </span>
                          )}
                        </span>
                        {!last && (
                          <span
                            className={
                              state === "done"
                                ? "my-1 h-6 w-px bg-emerald-400/30"
                                : "my-1 h-6 w-px bg-white/[0.07]"
                            }
                          />
                        )}
                      </div>
                      <div className={last ? "pb-0" : "pb-3"}>
                        <p
                          className={
                            state === "pending"
                              ? "text-[13px] font-medium text-zinc-500"
                              : "text-[13px] font-medium text-zinc-200"
                          }
                        >
                          {step.title}
                        </p>
                        <p className="mt-0.5 text-[12px] text-zinc-600">
                          {step.description}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          </div>

          <section className="flex min-h-[600px] flex-col overflow-hidden rounded-3xl border border-white/[0.08] bg-[#110f09]/80 shadow-[0_30px_90px_-40px_rgba(0,0,0,0.95)] backdrop-blur-xl lg:min-h-[660px]">
            <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-6 py-5 sm:px-7">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
                  02 · Review
                </p>
                <h2 className="mt-1.5 text-[18px] font-semibold tracking-tight text-zinc-100">
                  Review workspace
                </h2>
              </div>
              <span
                aria-live="polite"
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium ${status.className}`}
              >
                <span className="relative flex h-1.5 w-1.5">
                  {status.working && (
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-300 opacity-60" />
                  )}
                  <span
                    className={`relative inline-flex h-1.5 w-1.5 rounded-full ${status.dot}`}
                  />
                </span>
                {status.label}
              </span>
            </div>

            <div className="flex flex-1 flex-col px-6 py-7 sm:px-7">
              {error && (
                <div
                  role="alert"
                  className="mb-5 flex items-start gap-3 rounded-xl border border-rose-400/20 bg-rose-400/[0.06] px-4 py-3.5 text-[15px] text-rose-200"
                >
                  <Alert className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
                  <p className="flex-1 leading-relaxed">{error}</p>
                  <button
                    type="button"
                    onClick={() => setError(null)}
                    className="shrink-0 rounded-md px-2 py-0.5 text-[12px] font-medium text-rose-300/80 transition hover:bg-rose-400/10 hover:text-rose-200"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {phase === "idle" && <EmptyState />}

              {(phase === "drafting" || phase === "revising") && (
                <DraftingState revising={phase === "revising"} />
              )}

              {(phase === "review" || phase === "approving") && (
                <div className="animate-rise flex flex-1 flex-col">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                    <span className="rounded-md border border-white/10 bg-white/[0.03] px-2 py-1 font-medium text-zinc-300">
                      Draft {revisions + 1}
                    </span>
                    <span className="text-zinc-500">
                      {countWords(draft)} words · awaiting your call
                    </span>
                  </div>

                  <div className="mt-4 rounded-2xl border border-white/[0.07] bg-black/25 p-6 sm:p-7">
                    <p className="whitespace-pre-wrap text-[16.5px] leading-[1.9] text-zinc-200">
                      {draft}
                    </p>
                  </div>

                  {showFeedback ? (
                    <div className="mt-4 rounded-2xl border border-amber-400/20 bg-amber-400/[0.04] p-5">
                      <label
                        htmlFor="feedback"
                        className="text-[12px] font-semibold uppercase tracking-[0.16em] text-amber-200/80"
                      >
                        What should change?
                      </label>
                      <textarea
                        id="feedback"
                        ref={feedbackRef}
                        value={feedback}
                        onChange={(event) => setFeedback(event.target.value)}
                        onKeyDown={(event) => {
                          if (
                            (event.metaKey || event.ctrlKey) &&
                            event.key === "Enter"
                          ) {
                            event.preventDefault();
                            void requestRevision();
                          }
                        }}
                        placeholder="Be specific: tone, length, structure, things to keep or cut…"
                        className="mt-2.5 min-h-[120px] w-full resize-none rounded-xl border border-white/[0.08] bg-black/30 p-4 text-[15px] leading-relaxed text-zinc-100 outline-none transition placeholder:text-zinc-600 focus:border-amber-400/40 focus:ring-4 focus:ring-amber-400/[0.06]"
                      />
                      <div className="mt-3 flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setShowFeedback(false);
                            setFeedback("");
                          }}
                          className="rounded-lg px-4 py-2.5 text-[13px] font-medium text-zinc-400 transition hover:bg-white/[0.04] hover:text-zinc-200"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => void requestRevision()}
                          disabled={!feedback.trim() || busy}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-4 py-2.5 text-[13px] font-semibold text-amber-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Send revision
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
                      <button
                        type="button"
                        onClick={() => void approve()}
                        disabled={busy}
                        className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-linear-to-b from-yellow-300 to-amber-400 text-[14px] font-semibold text-amber-950 shadow-[0_12px_30px_-14px_rgba(250,204,21,0.5)] transition hover:from-yellow-200 hover:to-amber-300 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
                      >
                        {phase === "approving" ? (
                          <Spinner className="h-4 w-4" />
                        ) : (
                          <Check className="h-4 w-4" />
                        )}
                        {phase === "approving"
                          ? "Finishing…"
                          : "Approve & finish"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowFeedback(true)}
                        disabled={busy}
                        className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-white/[0.09] bg-white/[0.03] text-[14px] font-medium text-zinc-300 transition hover:border-white/20 hover:bg-white/[0.06] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Request changes
                      </button>
                    </div>
                  )}
                </div>
              )}

              {phase === "done" && (
                <div className="animate-rise flex flex-1 flex-col">
                  <div className="flex items-center gap-3 rounded-2xl border border-emerald-400/20 bg-emerald-400/[0.06] p-4">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-400/15 text-emerald-300">
                      <Check className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="text-[15px] font-semibold text-emerald-100">
                        Approved & finalized
                      </p>
                      <p className="mt-0.5 text-[13px] text-emerald-200/60">
                        Human sign-off recorded for this thread.
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 rounded-2xl border border-white/[0.07] bg-black/25 p-6 sm:p-7">
                    <p className="whitespace-pre-wrap text-[16.5px] leading-[1.9] text-zinc-200">
                      {finalText}
                    </p>
                  </div>

                  <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
                    <button
                      type="button"
                      onClick={reset}
                      className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-linear-to-b from-yellow-300 to-amber-400 text-[14px] font-semibold text-amber-950 transition hover:from-yellow-200 hover:to-amber-300"
                    >
                      Start a new brief
                      <ArrowRight className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void copyThreadId()}
                      className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-white/[0.09] bg-white/[0.03] text-[14px] font-medium text-zinc-300 transition hover:border-white/20 hover:bg-white/[0.06] hover:text-white"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Copy thread ID
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="border-t border-white/[0.06] px-6 py-5 sm:px-7">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-600">
                <Activity className="h-3.5 w-3.5" />
                Run log
              </div>

              {events.length === 0 ? (
                <p className="mt-2 text-[13px] text-zinc-600">
                  Each step will appear here as you work.
                </p>
              ) : (
                <ol className="mt-3 space-y-3">
                  {events.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex items-start gap-3 text-[13px]"
                    >
                      <span
                        className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${TONE_DOT[entry.tone]}`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="text-zinc-300">{entry.title}</span>
                          <span className="shrink-0 font-mono text-[11px] text-zinc-600">
                            {entry.time}
                          </span>
                        </div>
                        {entry.detail && (
                          <p className="mt-0.5 truncate text-zinc-600">
                            {entry.detail}
                          </p>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </section>
        </main>

        <footer className="mt-auto flex flex-col gap-2 border-t border-white/[0.05] py-7 text-[12px] text-zinc-600 sm:flex-row sm:items-center sm:justify-between">
          <p>LangGraph checkpointing · Redis persistence · DeepSeek drafting</p>
          <p>Built for humans in the loop.</p>
        </footer>
      </div>

      {threadViewerOpen && (
        <ThreadViewer
          initialThreadId={threadId}
          onClose={() => setThreadViewerOpen(false)}
        />
      )}
    </div>
  );
}

function ApiStatus({ online }: { online: boolean | null }) {
  const label =
    online === null ? "Checking API" : online ? "API online" : "API offline";

  return (
    <span
      className={
        online === false
          ? "inline-flex items-center gap-2 rounded-full border border-rose-400/20 bg-rose-400/[0.05] px-3.5 py-2 text-[12px] font-medium text-rose-200"
          : "inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.03] px-3.5 py-2 text-[12px] font-medium text-zinc-400"
      }
    >
      <span
        className={
          online === null
            ? "h-1.5 w-1.5 rounded-full bg-zinc-500"
            : online
              ? "h-1.5 w-1.5 rounded-full bg-emerald-400"
              : "h-1.5 w-1.5 rounded-full bg-rose-400"
        }
      />
      {label}
    </span>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center py-12 text-center">
      <div className="relative mb-6 flex h-28 w-28 items-center justify-center">
        <div className="absolute inset-0 rounded-full border border-white/[0.06]" />
        <div className="absolute inset-3 rounded-full border border-white/[0.08]" />
        <div className="absolute inset-7 rounded-full bg-amber-400/10 blur-md" />
        <Sparkles className="relative h-7 w-7 text-amber-300" />
      </div>
      <h3 className="text-xl font-semibold tracking-tight text-zinc-100">
        Your draft will land here
      </h3>
      <p className="mt-3 max-w-md text-[15px] leading-relaxed text-zinc-500">
        Describe what you need. DeepSeek writes the first draft, then the
        workflow pauses so you can review it before anything is finalized.
      </p>
    </div>
  );
}

function DraftingState({ revising }: { revising: boolean }) {
  return (
    <div className="animate-rise flex flex-1 flex-col">
      <div className="flex items-center gap-2 text-[13px] font-medium text-zinc-400">
        <Spinner className="h-3.5 w-3.5 text-amber-300" />
        {revising ? "Applying your feedback" : "DeepSeek is drafting"}
      </div>

      <div className="mt-8 space-y-4">
        <div className="shimmer h-3.5 w-[92%] rounded-full" />
        <div className="shimmer h-3.5 w-[84%] rounded-full" />
        <div className="shimmer h-3.5 w-[88%] rounded-full" />
        <div className="shimmer h-3.5 w-[61%] rounded-full" />
        <div className="shimmer mt-6 h-3.5 w-[90%] rounded-full" />
        <div className="shimmer h-3.5 w-[76%] rounded-full" />
        <div className="shimmer h-3.5 w-[83%] rounded-full" />
      </div>

      <p className="mt-auto pt-8 text-[13px] text-zinc-600">
        The workflow is checkpointed in Redis, so this run can pause and resume
        safely.
      </p>
    </div>
  );
}
