import { useState } from "react";
import { Activity, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Plus, Search, X, Zap } from "lucide-react";

const MEMORY_CATEGORIES = ["general", "personal", "projects", "study", "preferences"];

export default function LeftWing({
  body,
  pulse,
  roomLimit,
  memories,
  cameraOn,
  videoRef,
  onMove,
  onRecharge,
  onAddMemory,
  onDeleteMemory,
}) {
  const [tab, setTab] = useState("radar");
  const [newFact, setNewFact] = useState("");
  const [newCategory, setNewCategory] = useState("general");
  const [filterText, setFilterText] = useState("");
  const battery = Math.max(0, Math.min(100, body.battery_pct ?? 100));
  const leftPct = Math.max(8, Math.min(92, 50 + (body.x_cm / roomLimit) * 42));
  const topPct = Math.max(8, Math.min(92, 50 - (body.y_cm / roomLimit) * 42));

  const dpadBtn =
    "flex h-7 items-center justify-center rounded border border-amber-400/25 bg-[#181d27] text-gray-200 transition hover:border-amber-400 hover:text-amber-200 active:scale-95 cursor-pointer";

  function handleAddSubmit(e) {
    e.preventDefault();
    if (!newFact.trim()) return;
    onAddMemory(newFact.trim(), newCategory);
    setNewFact("");
  }

  const indexedMemories = memories.map((item, idx) =>
    typeof item === "string"
      ? { idx, fact: item, category: "general" }
      : { idx, fact: item.fact, category: item.category || "general" }
  );
  const needle = filterText.trim().toLowerCase();
  const visibleMemories = needle
    ? indexedMemories.filter(
        (m) => m.fact.toLowerCase().includes(needle) || m.category.toLowerCase().includes(needle)
      )
    : indexedMemories;

  return (
    <aside className="flex min-h-0 flex-col gap-3 overflow-hidden">
      {/* Compact Combined Telemetry Card (Power Cell + Host PC Pulse) */}
      <div className="hud-panel p-3.5">
        <div className="mb-2 flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.13em] text-amber-400">
          <span className="inline-flex items-center gap-1.5">
            <Activity className="h-3.5 w-3.5" />
            Telemetry
          </span>
          <button
            type="button"
            onClick={onRecharge}
            className="inline-flex cursor-pointer items-center gap-1 rounded border border-amber-400/35 bg-amber-400/10 px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-amber-200 transition hover:bg-amber-400 hover:text-gray-950"
          >
            <Zap className="h-2.5 w-2.5" />
            {battery.toFixed(0)}%
          </button>
        </div>

        <div className="mb-2.5 h-1.5 overflow-hidden rounded-xs bg-amber-400/15">
          <div
            className="h-full bg-gradient-to-r from-amber-600 to-amber-300 transition-all duration-300"
            style={{ width: `${battery}%` }}
          />
        </div>

        <div className="grid grid-cols-3 gap-1.5 font-mono text-[11px]">
          <div className="rounded border border-amber-400/15 bg-amber-400/5 px-2 py-1">
            <span className="block text-[9px] text-slate-400">CPU</span>
            <strong className="text-amber-200">{pulse ? `${pulse.cpu_pct}%` : "--"}</strong>
          </div>
          <div className="rounded border border-amber-400/15 bg-amber-400/5 px-2 py-1">
            <span className="block text-[9px] text-slate-400">RAM</span>
            <strong className="text-amber-200">{pulse ? `${pulse.ram_pct}%` : "--"}</strong>
          </div>
          <div className="rounded border border-amber-400/15 bg-amber-400/5 px-2 py-1">
            <span className="block text-[9px] text-slate-400">HOST</span>
            <strong
              className={
                pulse?.status === "STRESSED"
                  ? "text-red-400"
                  : pulse?.status === "BUSY"
                    ? "text-amber-300"
                    : "text-emerald-400"
              }
            >
              {pulse?.status || "..."}
            </strong>
          </div>
        </div>
      </div>

      {/* Live Optical Feed (shown only when Camera is On) */}
      <div className={`hud-panel p-3.5 ${cameraOn ? "" : "hidden"}`}>
        <div className="mb-2 flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.13em] text-amber-400">
          <span>Optical Feed</span>
          <span className="text-[10px] font-bold text-emerald-400">LIVE</span>
        </div>
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="block w-full -scale-x-100 rounded-md border border-amber-400/25 bg-[#07090d]"
        />
      </div>

      {/* Tabbed Radar / Memory Core Panel (Zero vertical overcrowding!) */}
      <div className="hud-panel flex min-h-0 flex-1 flex-col p-3.5">
        <div className="mb-3 grid grid-cols-2 gap-1 rounded border border-amber-400/20 bg-[#0b0e14] p-0.5 font-mono text-[10px] uppercase tracking-wider">
          <button
            type="button"
            onClick={() => setTab("radar")}
            className={`cursor-pointer rounded py-1 transition ${
              tab === "radar" ? "bg-amber-400 font-bold text-gray-950" : "text-slate-400 hover:text-amber-200"
            }`}
          >
            Room Radar
          </button>
          <button
            type="button"
            onClick={() => setTab("memories")}
            className={`cursor-pointer rounded py-1 transition ${
              tab === "memories" ? "bg-amber-400 font-bold text-gray-950" : "text-slate-400 hover:text-amber-200"
            }`}
          >
            Memories ({memories.length})
          </button>
        </div>

        {tab === "radar" ? (
          <div className="flex flex-1 flex-col justify-between gap-3">
            <div className="flex justify-between font-mono text-[10px] text-slate-400">
              <span>POS ({body.x_cm.toFixed(0)}, {body.y_cm.toFixed(0)}) CM</span>
              <span>HDG {body.heading_deg.toFixed(0)}°</span>
            </div>

            <div
              className="relative mx-auto aspect-square max-h-[175px] w-full overflow-hidden rounded-md border border-amber-400/25 bg-[#0b0e14]"
              style={{
                backgroundImage:
                  "linear-gradient(to right, rgba(244,185,66,0.07) 1px, transparent 1px), linear-gradient(to bottom, rgba(244,185,66,0.07) 1px, transparent 1px)",
                backgroundSize: "25% 25%",
              }}
            >
              <div
                className="absolute h-5 w-5 transition-all duration-300"
                style={{
                  left: `${leftPct}%`,
                  top: `${topPct}%`,
                  transform: `translate(-50%, -50%) rotate(${body.heading_deg}deg)`,
                }}
              >
                <div className="relative h-full w-full rounded-xs border-2 border-amber-100 bg-amber-400 shadow-[0_0_12px_rgba(244,185,66,0.5)]">
                  <div className="absolute -top-1.5 left-1/2 -translate-x-1/2 border-x-[4px] border-b-[5px] border-x-transparent border-b-amber-100" />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-[36px_36px_36px] justify-center gap-1.5">
              <div />
              <button type="button" onClick={() => onMove("forward")} className={dpadBtn} title="Drive forward (Up)">
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <div />
              <button type="button" onClick={() => onMove("spin_left")} className={dpadBtn} title="Spin left (Left)">
                <ArrowLeft className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={() => onMove("backward")} className={dpadBtn} title="Drive backward (Down)">
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={() => onMove("spin_right")} className={dpadBtn} title="Spin right (Right)">
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col">
            {memories.length > 0 && (
              <div className="relative mb-2">
                <Search className="pointer-events-none absolute top-1/2 left-2 h-3 w-3 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  placeholder="Filter by text or tag..."
                  className="w-full rounded border border-amber-400/15 bg-[#0b0e14] py-1 pr-2 pl-6.5 text-[11px] text-gray-200 placeholder-slate-500 outline-none focus:border-amber-400"
                />
              </div>
            )}

            <div className="mb-2 flex flex-1 flex-col gap-1.5 overflow-y-auto text-xs text-slate-300">
              {visibleMemories.length === 0 ? (
                <p className="text-slate-500">
                  {memories.length === 0 ? "No memories retained yet." : "No matching memories."}
                </p>
              ) : (
                visibleMemories.map(({ idx, fact, category }) => (
                  <div
                    key={`${idx}-${fact.slice(0, 12)}`}
                    className="group flex items-start justify-between gap-2 rounded-xs border-l-2 border-amber-400 bg-amber-400/5 px-2.5 py-1.5 leading-snug"
                  >
                    <div className="min-w-0">
                      <span className="mr-1.5 inline-block rounded bg-amber-400/15 px-1.5 py-0.2 font-mono text-[9px] uppercase tracking-wider text-amber-300">
                        {category}
                      </span>
                      <span className="break-words">{fact}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteMemory(idx)}
                      title="Delete memory"
                      className="shrink-0 cursor-pointer text-slate-500 opacity-60 transition hover:text-red-400 group-hover:opacity-100"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={handleAddSubmit} className="flex flex-col gap-1.5">
              <div className="flex gap-1.5">
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  aria-label="Memory category"
                  className="cursor-pointer rounded border border-amber-400/20 bg-[#0b0e14] px-1.5 py-1 font-mono text-[10px] uppercase text-amber-200 outline-none focus:border-amber-400"
                >
                  {MEMORY_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={newFact}
                  onChange={(e) => setNewFact(e.target.value)}
                  placeholder="Add memory..."
                  className="min-w-0 flex-1 rounded border border-amber-400/20 bg-[#0b0e14] px-2 py-1 text-xs text-gray-100 placeholder-slate-500 outline-none focus:border-amber-400"
                />
                <button
                  type="submit"
                  disabled={!newFact.trim()}
                  title="Save memory"
                  className="flex h-6.5 w-6.5 shrink-0 cursor-pointer items-center justify-center rounded border border-amber-400/40 bg-amber-400/10 text-amber-200 transition hover:bg-amber-400 hover:text-gray-950 disabled:opacity-35"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </aside>
  );
}
