import { useEffect, useState } from "react";
import { Check, ExternalLink, Pause, Play, RotateCcw } from "lucide-react";

const BAR_COUNT = 16;

function TimerWidget({ label, durationSeconds, onDone }) {
  const [remaining, setRemaining] = useState(durationSeconds);
  const [running, setRunning] = useState(true);

  useEffect(() => {
    setRemaining(durationSeconds);
    setRunning(true);
  }, [durationSeconds, label]);

  useEffect(() => {
    if (!running || remaining <= 0) return;
    const id = setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          setRunning(false);
          onDone?.();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [running, remaining, onDone]);

  const mins = String(Math.floor(remaining / 60)).padStart(2, "0");
  const secs = String(remaining % 60).padStart(2, "0");
  const pct = durationSeconds > 0 ? (remaining / durationSeconds) * 100 : 0;

  return (
    <div className="flex flex-col items-center gap-4 rounded-md border border-amber-400/30 bg-amber-400/5 p-5 text-center">
      <div className="font-mono text-xs uppercase tracking-[0.14em] text-amber-200">{label}</div>
      <div
        className={`font-mono text-5xl font-bold tracking-widest ${
          remaining === 0 ? "animate-pulse text-emerald-400" : "text-gray-100"
        }`}
      >
        {mins}:{secs}
      </div>
      <div className="h-2 w-full overflow-hidden rounded-xs bg-amber-400/15">
        <div
          className="h-full bg-gradient-to-r from-amber-600 to-amber-300 transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setRunning((r) => !r)}
          disabled={remaining === 0}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-amber-400/45 bg-amber-400/15 px-3 py-1.5 font-mono text-xs text-amber-200 transition hover:bg-amber-400 hover:text-gray-950 disabled:opacity-40"
        >
          {running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          {running ? "Pause" : "Resume"}
        </button>
        <button
          type="button"
          onClick={() => {
            setRemaining(durationSeconds);
            setRunning(true);
          }}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-amber-400/25 bg-[#141821] px-3 py-1.5 font-mono text-xs text-slate-300 transition hover:border-amber-400 hover:text-amber-200"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Restart
        </button>
      </div>
    </div>
  );
}

function ChecklistWidget({ items }) {
  const [checked, setChecked] = useState({});

  useEffect(() => {
    setChecked({});
  }, [items]);

  const doneCount = Object.values(checked).filter(Boolean).length;

  return (
    <div className="flex flex-col gap-2">
      <div className="font-mono text-[10px] tracking-wider text-slate-400">
        PROGRESS // {doneCount} OF {items.length} COMPLETE
      </div>
      {items.map((item, idx) => {
        const isDone = Boolean(checked[idx]);
        return (
          <button
            key={idx}
            type="button"
            onClick={() => setChecked((prev) => ({ ...prev, [idx]: !prev[idx] }))}
            className={`flex cursor-pointer items-start gap-2.5 rounded-md border p-2.5 text-left transition ${
              isDone
                ? "border-emerald-400/30 bg-emerald-400/10 text-slate-400 line-through"
                : "border-amber-400/20 bg-amber-400/5 text-gray-100 hover:border-amber-400/60"
            }`}
          >
            <span
              className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-xs border ${
                isDone ? "border-emerald-400 bg-emerald-400 text-gray-950" : "border-amber-400/50"
              }`}
            >
              {isDone && <Check className="h-3 w-3 stroke-[3]" />}
            </span>
            <span className="leading-snug">{item}</span>
          </button>
        );
      })}
    </div>
  );
}

function formatCleanHost(url) {
  if (!url) return "";
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export default function RightWing({
  showcase,
  showcaseFlashKey,
  onClearShowcase,
  onTimerComplete,
  audioStatus,
  barRefs,
}) {
  return (
    <aside className="flex min-h-0 flex-col gap-3 overflow-hidden">
      {/* Holographic Showcase Panel */}
      <div
        key={showcaseFlashKey}
        className={`hud-panel flex min-h-0 flex-1 flex-col p-3.5 ${showcase ? "showcase-flash" : ""}`}
      >
        <div className="mb-2.5 flex items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-[0.13em] text-amber-400">
          <span className="truncate">{showcase?.title || "Holographic Showcase"}</span>
          {showcase && (
            <button
              type="button"
              onClick={onClearShowcase}
              className="shrink-0 cursor-pointer rounded border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold tracking-wider text-amber-200 transition hover:bg-amber-400 hover:text-gray-950"
            >
              Standby
            </button>
          )}
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto text-xs">
          {!showcase && (
            <div className="flex flex-col gap-2.5">
              {[
                {
                  id: "01 // BODY",
                  status: "READY",
                  desc: "Simulated wheels, head servos, room radar, manual controls, and boundary reflexes.",
                },
                {
                  id: "02 // SANDBOX & WIDGETS",
                  status: "LOCKED",
                  desc: "Files, countdown timers, interactive checklists, and HUD notes materialize right here.",
                },
                {
                  id: "03 // RESEARCH & VISION",
                  status: "ONLINE",
                  desc: "Web searches, article extracts, and optical camera captures project live into this panel.",
                },
              ].map((s) => (
                <div key={s.id} className="rounded-md border border-amber-400/15 bg-amber-400/5 p-3">
                  <div className="mb-1 flex justify-between font-mono text-[11px] tracking-wider text-amber-200">
                    <span>{s.id}</span>
                    <span className="text-emerald-400">{s.status}</span>
                  </div>
                  <p className="leading-relaxed text-slate-400">{s.desc}</p>
                </div>
              ))}
            </div>
          )}

          {showcase?.kind === "system_pulse" && showcase.pulse && (
            <div className="flex flex-col gap-3">
              {[
                { label: "CPU LOAD", pct: showcase.pulse.cpu_pct, sub: showcase.pulse.status },
                {
                  label: "MEMORY (RAM)",
                  pct: showcase.pulse.ram_pct,
                  sub: `${showcase.pulse.ram_used_gb} / ${showcase.pulse.ram_total_gb} GB`,
                },
                {
                  label: "DISK USAGE",
                  pct: showcase.pulse.disk_pct,
                  sub: `${showcase.pulse.disk_free_gb} GB free`,
                },
              ].map((row) => (
                <div key={row.label} className="rounded-md border border-amber-400/20 bg-amber-400/5 p-2.5">
                  <div className="mb-1 flex justify-between font-mono text-[11px]">
                    <span className="text-amber-200">{row.label}</span>
                    <span className="text-slate-300">
                      {row.pct}% <span className="text-slate-500">({row.sub})</span>
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-xs bg-amber-400/15">
                    <div
                      className={`h-full transition-all ${
                        row.pct >= 85
                          ? "bg-red-400"
                          : "bg-gradient-to-r from-amber-600 to-amber-300"
                      }`}
                      style={{ width: `${Math.min(100, row.pct)}%` }}
                    />
                  </div>
                </div>
              ))}

              {showcase.pulse.pc_battery_pct != null && (
                <div className="flex justify-between rounded-md border border-amber-400/20 bg-amber-400/5 px-3 py-2 font-mono text-[11px]">
                  <span className="text-slate-400">HOST BATTERY</span>
                  <span className="text-amber-200">
                    {showcase.pulse.pc_battery_pct}% {showcase.pulse.pc_plugged_in ? "(PLUGGED IN)" : "(BATTERY)"}
                  </span>
                </div>
              )}

              {Array.isArray(showcase.pulse.top_processes) && showcase.pulse.top_processes.length > 0 && (
                <div className="flex flex-col gap-1">
                  <div className="font-mono text-[10px] tracking-wider text-slate-400">
                    TOP MEMORY APPS
                  </div>
                  {showcase.pulse.top_processes.map((proc, idx) => (
                    <div
                      key={idx}
                      className="flex justify-between rounded-xs border-l-2 border-amber-400 bg-amber-400/5 px-2.5 py-1 font-mono text-[11px]"
                    >
                      <span className="truncate text-gray-200">{proc.name}</span>
                      <span className="shrink-0 text-amber-200">{proc.ram_mb} MB</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {showcase?.kind === "top_processes" && (
            <div className="flex flex-col gap-1.5">
              {(showcase.processes || []).map((proc, idx) => (
                <div
                  key={idx}
                  className="flex justify-between rounded-xs border-l-2 border-amber-400 bg-amber-400/5 px-2.5 py-1.5 font-mono text-xs"
                >
                  <span className="truncate text-gray-200">{proc.name}</span>
                  <span className="shrink-0 text-amber-200">{proc.ram_mb} MB</span>
                </div>
              ))}
            </div>
          )}

          {showcase?.kind === "timer" && (
            <TimerWidget
              label={showcase.label || "Countdown"}
              durationSeconds={showcase.duration_seconds || 60}
              onDone={onTimerComplete}
            />
          )}

          {showcase?.kind === "checklist" && (
            <ChecklistWidget items={showcase.items || []} />
          )}

          {showcase?.kind === "note" && (
            <div className="whitespace-pre-wrap break-words rounded-md border border-amber-400/25 bg-amber-400/5 p-3.5 text-sm leading-relaxed text-gray-100">
              {showcase.content}
            </div>
          )}

          {showcase?.kind === "search_results" && (
            <div className="flex flex-col gap-2">
              {(showcase.items || []).map((item, idx) => {
                const host = formatCleanHost(item.url);
                return (
                  <a
                    key={idx}
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block rounded-md border border-amber-400/20 bg-amber-400/5 p-2.5 transition hover:border-amber-400 hover:bg-amber-400/10"
                  >
                    <div className="mb-1 flex items-start justify-between gap-1.5 font-semibold text-amber-200">
                      <span>{item.title || "Untitled"}</span>
                      <ExternalLink className="mt-0.5 h-3 w-3 shrink-0 opacity-70" />
                    </div>
                    {host && (
                      <div className="mb-1 truncate font-mono text-[10px] text-amber-300/60">{host}</div>
                    )}
                    <p className="line-clamp-3 leading-snug text-slate-300">{item.snippet}</p>
                  </a>
                );
              })}
            </div>
          )}

          {showcase?.kind === "webpage" && (
            <>
              <a
                href={showcase.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-2 rounded-md border border-amber-400/25 bg-amber-400/5 px-2.5 py-2 text-amber-200 hover:border-amber-400"
              >
                <span className="truncate font-mono text-[11px]">{showcase.url}</span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0" />
              </a>
              <pre className="flex-1 overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-amber-400/20 bg-[#07090d] p-2.5 font-mono text-[11px] leading-relaxed text-slate-200">
                {showcase.content}
              </pre>
            </>
          )}

          {showcase?.kind === "file" && (
            <>
              <div className="font-mono text-[10px] text-slate-400">
                TOTAL LINES: {showcase.total_lines || 0}
              </div>
              <pre className="flex-1 overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-amber-400/20 bg-[#07090d] p-2.5 font-mono text-[11px] leading-relaxed text-slate-200">
                {showcase.content}
              </pre>
            </>
          )}

          {showcase?.kind === "file_list" && (
            <div className="flex flex-col gap-1.5">
              {(showcase.entries || []).map((entry, idx) => (
                <div
                  key={idx}
                  className="rounded-xs border-l-2 border-amber-400 bg-amber-400/5 px-2.5 py-1.5 font-mono text-gray-200"
                >
                  {entry}
                </div>
              ))}
            </div>
          )}

          {showcase?.kind === "file_matches" && (
            <div className="flex flex-col gap-2">
              {(showcase.matches || []).map((m, idx) => (
                <div key={idx} className="rounded-md border border-amber-400/20 bg-amber-400/5 p-2.5">
                  <div className="mb-1 font-mono font-semibold text-amber-200">
                    {m.file}:{m.line}
                  </div>
                  <div className="font-mono text-slate-300">{m.snippet}</div>
                </div>
              ))}
            </div>
          )}

          {showcase?.kind === "camera" && showcase.image_data && (
            <div className="flex flex-col gap-2">
              <img
                src={showcase.image_data}
                alt="Primo optical snapshot"
                className="w-full rounded-md border border-amber-400/50 shadow-[0_0_18px_rgba(244,185,66,0.2)]"
              />
              <span className="font-mono text-[11px] text-slate-400">
                Optical snapshot analyzed by Primo.
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Audio-Reactive Neural Matrix Bars */}
      <div className="hud-panel shrink-0 p-3.5">
        <div className="mb-2 flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.13em] text-amber-400">
          <span>Neural Audio Matrix</span>
          <span className="text-[10px] text-slate-400">{audioStatus}</span>
        </div>
        <div className="flex h-11 items-end gap-1 pt-1" aria-hidden="true">
          {Array.from({ length: BAR_COUNT }).map((_, idx) => (
            <span
              key={idx}
              ref={(el) => {
                barRefs.current[idx] = el;
              }}
              className="flex-1 rounded-xs bg-gradient-to-t from-amber-500/25 to-amber-200 transition-[height,opacity] duration-75"
              style={{ height: "18%", opacity: 0.5 }}
            />
          ))}
        </div>
      </div>
    </aside>
  );
}
