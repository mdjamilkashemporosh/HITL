"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Alert, Check, Copy, History, Sparkles, Spinner, X } from "./icons";

type ThreadMessage = {
  role: "human" | "assistant";
  kind: "brief" | "draft" | "feedback" | "final";
  content: string;
  at?: string;
};

type ThreadResponse = {
  threadId: string;
  status: "needs_review" | "done" | "in_progress";
  state: {
    task?: string;
    draft?: string;
    feedback?: string;
    final?: string;
  };
  messages: ThreadMessage[];
  checkpointCount: number;
  createdAt?: string;
  updatedAt?: string;
};

const THREAD_STATUS: Record<
  ThreadResponse["status"],
  { label: string; className: string; dot: string }
> = {
  needs_review: {
    label: "Needs review",
    className: "border-orange-300/20 bg-orange-300/[0.06] text-orange-200",
    dot: "bg-orange-300",
  },
  done: {
    label: "Approved",
    className: "border-emerald-300/20 bg-emerald-300/[0.06] text-emerald-200",
    dot: "bg-emerald-300",
  },
  in_progress: {
    label: "In progress",
    className: "border-amber-300/20 bg-amber-300/[0.06] text-amber-200",
    dot: "bg-amber-300",
  },
};

const MESSAGE_STYLE: Record<
  ThreadMessage["kind"],
  { label: string; container: string; accent: string }
> = {
  brief: {
    label: "Brief",
    container: "border-white/[0.07] bg-white/[0.03]",
    accent: "text-zinc-400",
  },
  feedback: {
    label: "Feedback",
    container: "border-amber-400/20 bg-amber-400/[0.04]",
    accent: "text-amber-200/80",
  },
  draft: {
    label: "Draft",
    container: "border-white/[0.07] bg-black/25",
    accent: "text-amber-200/80",
  },
  final: {
    label: "Final",
    container: "border-emerald-400/20 bg-emerald-400/[0.05]",
    accent: "text-emerald-200/80",
  },
};

function formatAt(value?: string): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function ThreadViewer({
  initialThreadId,
  onClose,
}: {
  initialThreadId?: string;
  onClose: () => void;
}) {
  const [threadId, setThreadId] = useState(initialThreadId ?? "");
  const [thread, setThread] = useState<ThreadResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKey);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKey);
    };
  }, [onClose]);

  async function load(event: FormEvent) {
    event.preventDefault();
    const id = threadId.trim();

    if (!id) {
      setError("Enter a thread ID to load.");
      return;
    }

    setLoading(true);
    setError(null);
    setThread(null);

    try {
      const response = await fetch(`/api/threads/${encodeURIComponent(id)}`, {
        cache: "no-store",
      });
      const data = await response.json().catch(() => null);

      if (!response.ok) {
        const message =
          data && typeof data.error === "string"
            ? data.error
            : `Thread lookup failed (${response.status})`;
        throw new Error(message);
      }

      setThread(data as ThreadResponse);
      setThreadId((data as ThreadResponse).threadId ?? id);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not load this thread.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function copyThreadId() {
    if (!thread) return;
    try {
      await navigator.clipboard.writeText(thread.threadId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1_800);
    } catch {
      setError("Could not copy the thread ID to your clipboard.");
    }
  }

  const status = thread ? THREAD_STATUS[thread.status] : null;

  return (
    <div
      role="presentation"
      onMouseDown={onClose}
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm sm:p-6"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="thread-dialog-title"
        onMouseDown={(event) => event.stopPropagation()}
        className="animate-rise my-auto w-full max-w-3xl overflow-hidden rounded-3xl border border-white/10 bg-[#110f09] shadow-[0_40px_120px_-30px_rgba(0,0,0,1)]"
      >
        <div className="flex items-start justify-between gap-4 border-b border-white/[0.06] px-6 py-5">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.03] text-amber-300">
              <History className="h-[18px] w-[18px]" />
            </span>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
                Thread lookup
              </p>
              <h2
                id="thread-dialog-title"
                className="mt-1 text-[18px] font-semibold tracking-tight text-zinc-100"
              >
                Conversation history
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close thread history"
            className="rounded-lg border border-white/[0.07] bg-white/[0.03] p-2 text-zinc-400 transition hover:border-white/15 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={(event) => void load(event)}
          className="flex flex-col gap-2.5 border-b border-white/[0.06] px-6 py-5 sm:flex-row"
        >
          <div className="relative flex-1">
            <History className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-600" />
            <input
              value={threadId}
              onChange={(event) => setThreadId(event.target.value)}
              placeholder="hitl-1a2b3c4d"
              spellCheck={false}
              autoComplete="off"
              autoFocus
              aria-label="Thread ID"
              className="h-11 w-full rounded-xl border border-white/[0.08] bg-black/30 pl-10 pr-4 font-mono text-[13px] text-zinc-100 outline-none transition placeholder:text-zinc-600 focus:border-amber-400/40 focus:bg-black/40 focus:ring-4 focus:ring-amber-400/[0.07]"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !threadId.trim()}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-linear-to-b from-yellow-300 to-amber-400 px-5 text-[13px] font-semibold text-amber-950 transition hover:from-yellow-200 hover:to-amber-300 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {loading ? (
              <Spinner className="h-4 w-4" />
            ) : (
              <History className="h-4 w-4" />
            )}
            Load thread
          </button>
        </form>

        <div className="max-h-[62vh] overflow-y-auto px-6 py-5">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-xl border border-rose-400/20 bg-rose-400/[0.06] px-4 py-3.5 text-[14px] text-rose-200"
            >
              <Alert className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
              <p className="flex-1 leading-relaxed">{error}</p>
              <button
                type="button"
                onClick={() => setError(null)}
                className="shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium text-rose-300/80 transition hover:bg-rose-400/10 hover:text-rose-200"
              >
                Dismiss
              </button>
            </div>
          )}

          {loading && (
            <div className="space-y-4">
              <div className="shimmer h-3 w-40 rounded-full" />
              <div className="shimmer h-24 w-full rounded-2xl" />
              <div className="shimmer h-24 w-11/12 rounded-2xl" />
            </div>
          )}

          {!loading && !thread && !error && (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/[0.07] bg-white/[0.02] text-zinc-500">
                <History className="h-6 w-6" />
              </span>
              <p className="mt-4 max-w-sm text-[15px] leading-relaxed text-zinc-400">
                Paste a thread ID to replay its brief, drafts, feedback, and
                approval.
              </p>
              <p className="mt-2 font-mono text-[11px] text-zinc-600">
                Example: hitl-1a2b3c4d
              </p>
            </div>
          )}

          {thread && status && (
            <div className="animate-rise">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${status.className}`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${status.dot}`}
                    />
                    {status.label}
                  </span>
                  <span className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] text-zinc-400">
                    {thread.checkpointCount} checkpoint
                    {thread.checkpointCount === 1 ? "" : "s"}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => void copyThreadId()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.07] bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-medium text-zinc-400 transition hover:border-white/15 hover:text-zinc-200"
                >
                  {copied ? (
                    <Check className="h-3 w-3 text-amber-300" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  {copied ? "Copied" : "Copy thread ID"}
                </button>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-zinc-600">
                <span className="truncate">{thread.threadId}</span>
                {thread.createdAt && (
                  <span>Started {formatAt(thread.createdAt)}</span>
                )}
                {thread.updatedAt && (
                  <span>Updated {formatAt(thread.updatedAt)}</span>
                )}
              </div>

              {thread.messages.length === 0 ? (
                <p className="mt-6 rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-3 text-[13px] text-zinc-500">
                  This thread exists but has no recorded messages yet.
                </p>
              ) : (
                <ol className="mt-6 space-y-4">
                  {thread.messages.map((message, index) => (
                    <ThreadMessageRow
                      key={`${message.kind}-${index}`}
                      message={message}
                    />
                  ))}
                </ol>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ThreadMessageRow({ message }: { message: ThreadMessage }) {
  const style = MESSAGE_STYLE[message.kind];
  const at = formatAt(message.at);
  const human = message.role === "human";

  return (
    <li className="flex gap-3">
      <span
        className={
          human
            ? "mt-5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-[9px] font-semibold uppercase tracking-wide text-zinc-400"
            : "mt-5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-amber-400/20 bg-amber-400/10 text-amber-300"
        }
      >
        {human ? "You" : <Sparkles className="h-3.5 w-3.5" />}
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-3">
          <span
            className={`text-[10px] font-semibold uppercase tracking-[0.16em] ${style.accent}`}
          >
            {style.label}
          </span>
          {at && (
            <span className="shrink-0 font-mono text-[10px] text-zinc-600">
              {at}
            </span>
          )}
        </div>
        <div className={`mt-1.5 rounded-2xl border p-4 ${style.container}`}>
          <p className="whitespace-pre-wrap text-[14.5px] leading-[1.8] text-zinc-200">
            {message.content}
          </p>
        </div>
      </div>
    </li>
  );
}
