import { Activity, ArrowRight, MessageSquare, Sliders, Sparkles, Zap } from "lucide-react";
import JarvisCore from "./JarvisCore.jsx";

export default function HomeView({
  body,
  pulse,
  memoriesCount,
  isBusy,
  isIdleSleepy,
  ticker,
  ringsRef,
  auraRef,
  onNavigate,
  onRecharge,
  onTriggerCheckin,
}) {
  const battery = Math.max(0, Math.min(100, body.battery_pct ?? 100));

  return (
    <main className="mx-auto grid w-full max-w-[1220px] flex-1 grid-cols-[270px_1fr_270px] items-center gap-6 px-6 py-8 max-lg:grid-cols-1 max-lg:py-5">
      {/* Left Wing: Live Telemetry Summary */}
      <section className="flex flex-col gap-4">
        <div className="hud-panel p-4">
          <div className="mb-2 flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.13em] text-amber-400">
            <span>Power Cell</span>
            <button
              type="button"
              onClick={onRecharge}
              className="inline-flex cursor-pointer items-center gap-1 rounded border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold tracking-wider text-amber-200 transition hover:bg-amber-400 hover:text-gray-950"
            >
              <Zap className="h-3 w-3" />
              Recharge
            </button>
          </div>
          <div className="flex items-baseline justify-between font-mono">
            <span className="text-2xl font-bold text-gray-100">{battery.toFixed(0)}%</span>
            <span className="text-[11px] text-slate-400">RESERVE</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-xs bg-amber-400/15">
            <div
              className="h-full bg-gradient-to-r from-amber-600 to-amber-300 shadow-[0_0_10px_rgba(244,185,66,0.45)] transition-all duration-300"
              style={{ width: `${battery}%` }}
            />
          </div>
        </div>

        <div className="hud-panel p-4">
          <div className="mb-2 flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.13em] text-amber-400">
            <span>Memory Core</span>
            <span className="text-[10px] text-slate-400">PERSISTENT</span>
          </div>
          <div className="flex items-baseline justify-between font-mono">
            <span className="text-2xl font-bold text-gray-100">{memoriesCount}</span>
            <span className="text-[11px] text-slate-400">RECORDS</span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
            Retained facts and conversation history stored locally.
          </p>
        </div>

        <div className="hud-panel p-4">
          <div className="mb-2 flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.13em] text-amber-400">
            <span className="inline-flex items-center gap-1.5">
              <Activity className="h-3.5 w-3.5" />
              PC System Pulse
            </span>
            <span
              className={`text-[10px] font-bold ${
                pulse?.status === "STRESSED"
                  ? "text-red-400"
                  : pulse?.status === "BUSY"
                    ? "text-amber-300"
                    : "text-emerald-400"
              }`}
            >
              {pulse?.status || "SCANNING"}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 font-mono">
            <div className="rounded border border-amber-400/15 bg-amber-400/5 px-2.5 py-2">
              <span className="block text-[10px] text-slate-400">CPU LOAD</span>
              <strong className="text-sm text-amber-200">{pulse ? `${pulse.cpu_pct}%` : "--"}</strong>
            </div>
            <div className="rounded border border-amber-400/15 bg-amber-400/5 px-2.5 py-2">
              <span className="block text-[10px] text-slate-400">RAM USED</span>
              <strong className="text-sm text-amber-200">{pulse ? `${pulse.ram_pct}%` : "--"}</strong>
            </div>
          </div>
          {pulse?.pc_battery_pct != null && (
            <div className="mt-2 flex justify-between font-mono text-[10px] text-slate-400">
              <span>HOST BATTERY</span>
              <span className="text-amber-200">
                {pulse.pc_battery_pct}% {pulse.pc_plugged_in ? "(CHARGING)" : ""}
              </span>
            </div>
          )}
        </div>
      </section>

      {/* Centerpiece: Large Golden-Amber JARVIS Core */}
      <section className="flex flex-col items-center text-center max-lg:order-first">
        <div className="w-full max-w-[340px]">
          <JarvisCore
            mood={body.eye_mood}
            isBusy={isBusy}
            isIdleSleepy={isIdleSleepy}
            ticker={ticker}
            ringsRef={ringsRef}
            auraRef={auraRef}
            large
          />
        </div>

        <h1 className="mt-4 font-mono text-3xl font-bold tracking-[0.22em] text-gray-100">PRIMO</h1>
        <p className="mt-2 max-w-[440px] text-sm leading-relaxed text-slate-400">
          Personal Companion AI Agent with multimodal webcam vision, natural English voice synthesis,
          Filipino/Taglish comprehension, holographic showcase tools, and sandboxed file exploration.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate("/chat")}
            className="inline-flex cursor-pointer items-center gap-2 rounded-md bg-gradient-to-br from-amber-500 to-amber-300 px-6 py-3 font-mono text-xs font-bold uppercase tracking-[0.14em] text-gray-950 shadow-[0_0_26px_rgba(244,185,66,0.34)] transition hover:-translate-y-0.5 hover:shadow-[0_0_34px_rgba(244,185,66,0.55)]"
          >
            <MessageSquare className="h-4 w-4" />
            Open Chat Interface
            <ArrowRight className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate("/config")}
            className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-amber-400/45 bg-amber-400/10 px-5 py-3 font-mono text-xs font-semibold uppercase tracking-[0.12em] text-amber-200 transition hover:bg-amber-400 hover:text-gray-950"
          >
            <Sliders className="h-4 w-4" />
            Configuration
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              onNavigate("/chat");
              onTriggerCheckin();
            }}
            className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-amber-400/30 bg-[#141821] px-4 py-3 font-mono text-xs font-semibold uppercase tracking-[0.12em] text-slate-200 transition hover:border-amber-400 hover:text-amber-200 disabled:opacity-40"
          >
            <Sparkles className="h-4 w-4 text-amber-300" />
            Desk Check-In
          </button>
        </div>
      </section>

      {/* Right Wing: Subsystems Overview */}
      <section className="flex flex-col gap-4">
        {[
          {
            code: "SUBSYSTEM 01",
            status: "READY",
            title: "Companion Body",
            desc: "Simulated wheels, head servos, room radar, keyboard driving, and boundary reflexes.",
          },
          {
            code: "SUBSYSTEM 02",
            status: "LOCKED",
            title: "File Sandbox & Research",
            desc: "Reads approved local folders with secret-file shielding plus SSRF-hardened web research.",
          },
          {
            code: "SUBSYSTEM 03",
            status: "ONLINE",
            title: "Voice, Vision & Showcase",
            desc: "Natural neural voices, Hey Primo wake word, webcam analysis, timers, and checklists.",
          },
        ].map((item) => (
          <div key={item.code} className="hud-panel p-4">
            <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] tracking-[0.13em] text-amber-400">
              <span>{item.code}</span>
              <span className="inline-flex items-center gap-1.5 text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_#4ade80]" />
                {item.status}
              </span>
            </div>
            <div className="mb-1 text-sm font-semibold text-gray-100">{item.title}</div>
            <p className="text-xs leading-relaxed text-slate-400">{item.desc}</p>
          </div>
        ))}
      </section>
    </main>
  );
}
