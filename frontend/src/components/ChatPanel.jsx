import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Mic, Send, Square } from "lucide-react";

const QUICK_PROMPTS = [
  { label: "Scan PC pulse", prompt: "Check my PC system pulse and tell me how my laptop is doing!" },
  { label: "1-min timer", prompt: "Set a 1 minute focus timer on my showcase!" },
  { label: "Git status", prompt: "Check git status in my project folder" },
  { label: "Web research", prompt: "Search the web for the latest news in robotics" },
];

function renderInlineMarkdown(text) {
  const parts = String(text).split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code key={i} className="rounded bg-[#10141c] px-1.5 py-0.5 font-mono text-[0.82em] text-amber-200">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

function CollapsibleActions({ actions }) {
  const [open, setOpen] = useState(false);
  if (!actions || actions.length === 0) return null;

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex cursor-pointer items-center gap-1 rounded border border-amber-400/25 bg-amber-400/8 px-2 py-0.5 font-mono text-[10px] tracking-wider text-amber-200/85 transition hover:border-amber-400/60 hover:text-amber-200"
      >
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        <span>
          {actions.length} {actions.length === 1 ? "ACTION" : "ACTIONS"}
        </span>
      </button>

      {open && (
        <div className="flex flex-wrap gap-1 pt-0.5">
          {actions.map((act, idx) => (
            <span
              key={idx}
              className="rounded border border-amber-400/25 bg-amber-400/10 px-2 py-0.5 font-mono text-[10px] text-amber-200"
            >
              {act}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export default function ChatPanel({
  messages,
  isBusy,
  isListening,
  handsFree,
  canRecord,
  inputRef,
  onSend,
  onToggleMic,
}) {
  const [draft, setDraft] = useState("");
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  function handleSubmit(e) {
    e.preventDefault();
    if (!draft.trim() || isBusy) return;
    onSend(draft.trim());
    setDraft("");
  }

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-5 py-4">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex max-w-[84%] flex-col gap-1.5 ${
              msg.role === "user" ? "self-end items-end" : "self-start items-start"
            }`}
          >
            <CollapsibleActions actions={msg.actions} />

            <div
              className={`whitespace-pre-wrap break-words rounded-xl px-4 py-2.5 text-sm leading-relaxed ${
                msg.role === "user"
                  ? "rounded-br-xs border border-amber-400/35 bg-amber-400/14 text-gray-100"
                  : msg.role === "error"
                    ? "rounded-bl-xs border border-red-400/40 bg-red-500/10 text-red-200"
                    : "rounded-bl-xs border border-slate-400/18 bg-[#161b25]/92 text-gray-100"
              }`}
            >
              {msg.role === "primo" ? renderInlineMarkdown(msg.text) : msg.text}
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>

      {/* Quick Prompts shown cleanly on fresh conversations */}
      {messages.length <= 2 && (
        <div className="flex flex-wrap gap-1.5 px-5 pb-2.5">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q.label}
              type="button"
              disabled={isBusy}
              onClick={() => onSend(q.prompt)}
              className="cursor-pointer rounded-full border border-amber-400/20 bg-[#141821]/85 px-3 py-1 text-xs text-slate-400 transition hover:border-amber-400 hover:text-amber-200 disabled:opacity-40"
            >
              {q.label}
            </button>
          ))}
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-amber-400/15 bg-[#0b0e13]/90 px-4 py-3"
      >
        <button
          type="button"
          onClick={onToggleMic}
          disabled={!canRecord || isBusy}
          title={isListening ? "Click to stop & send" : "Click to record voice"}
          className={`flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border transition disabled:cursor-not-allowed disabled:opacity-40 ${
            isListening
              ? "animate-pulse border-amber-300 bg-amber-400 text-gray-950 shadow-[0_0_16px_rgba(244,185,66,0.55)]"
              : "border-amber-400/25 bg-[#181d27] text-slate-400 hover:border-amber-400 hover:text-amber-200"
          }`}
        >
          {isListening ? <Square className="h-4 w-4 fill-current" /> : <Mic className="h-4 w-4" />}
        </button>

        <input
          ref={inputRef}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          disabled={isBusy}
          placeholder={
            isListening
              ? handsFree
                ? "Listening... pause to send"
                : "Recording... click mic again to send"
              : "Speak or type to Primo (English / Filipino)..."
          }
          className="flex-1 rounded-lg border border-amber-400/25 bg-[#181d27] px-3.5 py-2 text-sm text-gray-100 placeholder-slate-500 outline-none transition focus:border-amber-400 disabled:opacity-50"
        />

        <button
          type="submit"
          disabled={isBusy || !draft.trim()}
          className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg bg-gradient-to-br from-amber-500 to-amber-300 px-4 font-mono text-xs font-bold uppercase tracking-wider text-gray-950 transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Send className="h-3.5 w-3.5" />
          Send
        </button>
      </form>
    </>
  );
}
