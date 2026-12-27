import { useEffect, useState } from "react";
import {
  Camera,
  CameraOff,
  Headphones,
  Home,
  MessageSquare,
  Radio,
  Sliders,
  Volume2,
  VolumeX,
} from "lucide-react";

export default function TopBar({
  route,
  onNavigate,
  cameraOn,
  onToggleCamera,
  wakeWordOn,
  onToggleWakeWord,
  handsFree,
  onToggleHandsFree,
  canRecord,
  voiceEnabled,
  onToggleVoice,
}) {
  const [clock, setClock] = useState(() => new Date().toTimeString().slice(0, 8));

  useEffect(() => {
    const id = setInterval(() => setClock(new Date().toTimeString().slice(0, 8)), 1000);
    return () => clearInterval(id);
  }, []);

  const btnBase =
    "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed";
  const btnIdle =
    "border-amber-400/20 bg-[#141821]/90 text-slate-400 hover:border-amber-400/60 hover:text-amber-200";
  const btnActive =
    "border-amber-400/65 bg-amber-400/15 text-amber-200 shadow-[0_0_12px_rgba(244,185,66,0.18)]";

  const navItems = [
    { path: "/", label: "Home", Icon: Home },
    { path: "/chat", label: "Chat", Icon: MessageSquare },
    { path: "/config", label: "Config", Icon: Sliders },
  ];

  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-400/20 bg-[#0b0e13]/90 px-5 py-2.5 backdrop-blur-md">
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => onNavigate("/")}
          className="cursor-pointer font-mono text-sm font-bold tracking-[0.14em] text-amber-400"
        >
          PRIMO <span className="hidden text-xs font-normal tracking-wider text-slate-400 sm:inline">// COMPANION AI AGENT</span>
        </button>

        <nav className="flex items-center gap-1 rounded-md border border-amber-400/20 bg-[#12161f] p-0.5">
          {navItems.map(({ path, label, Icon }) => {
            const active = route === path;
            return (
              <button
                key={path}
                type="button"
                onClick={() => onNavigate(path)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider transition ${
                  active
                    ? "bg-amber-400 font-bold text-gray-950"
                    : "text-slate-400 hover:text-amber-200"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="flex items-center gap-2">
        {route === "/chat" && (
          <>
            <button
              type="button"
              onClick={onToggleCamera}
              className={`${btnBase} ${cameraOn ? btnActive : btnIdle}`}
              title="Toggle webcam vision"
            >
              {cameraOn ? <Camera className="h-3.5 w-3.5" /> : <CameraOff className="h-3.5 w-3.5" />}
              <span className="hidden md:inline">Cam</span>
            </button>

            <button
              type="button"
              onClick={onToggleWakeWord}
              disabled={!canRecord}
              className={`${btnBase} ${wakeWordOn ? btnActive : btnIdle}`}
              title='Wake word ("Hey Primo")'
            >
              <Radio className={`h-3.5 w-3.5 ${wakeWordOn ? "animate-pulse" : ""}`} />
              <span className="hidden md:inline">Wake</span>
            </button>

            <button
              type="button"
              onClick={onToggleHandsFree}
              disabled={!canRecord}
              className={`${btnBase} ${handsFree ? btnActive : btnIdle}`}
              title="Hands-Free continuous voice"
            >
              <Headphones className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Auto</span>
            </button>

            <button
              type="button"
              onClick={onToggleVoice}
              className={`${btnBase} ${voiceEnabled ? btnActive : btnIdle}`}
              title="Toggle voice output"
            >
              {voiceEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              <span className="hidden md:inline">Voice</span>
            </button>
          </>
        )}

        <div className="hidden items-center gap-2 rounded-full border border-amber-400/20 bg-amber-400/5 px-3 py-1 font-mono text-[11px] tracking-wider text-amber-200 lg:inline-flex">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400 shadow-[0_0_8px_#4ade80]" />
          <span>{clock}</span>
        </div>
      </div>
    </header>
  );
}
