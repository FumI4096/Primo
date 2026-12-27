import { useEffect, useState } from "react";
import {
  Camera,
  CameraOff,
  Headphones,
  Home,
  MessageSquare,
  Radio,
  RotateCcw,
  Sliders,
  Volume2,
  VolumeX,
} from "lucide-react";

const VOICE_OPTIONS = [
  { value: "ava", label: "Ava (Natural)" },
  { value: "emma", label: "Emma (Warm)" },
  { value: "andrew", label: "Andrew (JARVIS Style)" },
  { value: "aria", label: "Aria (Expressive)" },
  { value: "sonia", label: "Sonia (British)" },
];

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
  selectedVoice,
  onChangeVoice,
  voiceEnabled,
  onToggleVoice,
  onReset,
}) {
  const [clock, setClock] = useState(() => new Date().toTimeString().slice(0, 8));

  useEffect(() => {
    const id = setInterval(() => setClock(new Date().toTimeString().slice(0, 8)), 1000);
    return () => clearInterval(id);
  }, []);

  const btnBase =
    "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed";
  const btnIdle =
    "border-amber-400/25 bg-[#141821]/90 text-slate-400 hover:border-amber-400/60 hover:text-amber-200";
  const btnActive =
    "border-amber-400/65 bg-amber-400/15 text-amber-200 shadow-[0_0_12px_rgba(244,185,66,0.18)]";

  const navItems = [
    { path: "/", label: "Home", Icon: Home },
    { path: "/chat", label: "Chat", Icon: MessageSquare },
    { path: "/config", label: "Config", Icon: Sliders },
  ];

  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-400/20 bg-[#0b0e13]/90 px-5 py-2.5 backdrop-blur-md">
      <div className="flex items-center gap-3.5">
        <button
          type="button"
          onClick={() => onNavigate("/")}
          className="cursor-pointer font-mono text-sm font-bold tracking-[0.14em] text-amber-400"
        >
          PRIMO <span className="text-xs font-normal tracking-wider text-slate-400">// COMPANION AI AGENT</span>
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

        <div className="hidden items-center gap-2 rounded-full border border-amber-400/20 bg-amber-400/5 px-3 py-1 font-mono text-[11px] tracking-wider text-amber-200 xl:inline-flex">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400 shadow-[0_0_8px_#4ade80]" />
          <span>SYS ONLINE</span>
          <span>{clock}</span>
        </div>
      </div>

      {route === "/chat" ? (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleCamera}
            className={`${btnBase} ${cameraOn ? btnActive : btnIdle}`}
            title="Toggle webcam vision"
          >
            {cameraOn ? <Camera className="h-3.5 w-3.5" /> : <CameraOff className="h-3.5 w-3.5" />}
            <span>{cameraOn ? "Camera: On" : "Camera: Off"}</span>
          </button>

          <button
            type="button"
            onClick={onToggleWakeWord}
            disabled={!canRecord}
            className={`${btnBase} ${wakeWordOn ? btnActive : btnIdle}`}
            title='Listen passively for "Hey Primo"'
          >
            <Radio className={`h-3.5 w-3.5 ${wakeWordOn ? "animate-pulse" : ""}`} />
            <span>{wakeWordOn ? 'Wake: "Hey Primo"' : "Wake: Off"}</span>
          </button>

          <button
            type="button"
            onClick={onToggleHandsFree}
            disabled={!canRecord}
            className={`${btnBase} ${handsFree ? btnActive : btnIdle}`}
            title="Auto-listen after Primo speaks"
          >
            <Headphones className="h-3.5 w-3.5" />
            <span>{handsFree ? "Hands-Free: On" : "Hands-Free: Off"}</span>
          </button>

          <select
            value={selectedVoice}
            onChange={(e) => onChangeVoice(e.target.value)}
            aria-label="Voice"
            className="cursor-pointer rounded-md border border-amber-400/25 bg-[#141821] px-2.5 py-1.5 text-xs text-gray-100 outline-none transition hover:border-amber-400/60 focus:border-amber-400"
          >
            {VOICE_OPTIONS.map((v) => (
              <option key={v.value} value={v.value}>
                {v.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onToggleVoice}
            className={`${btnBase} ${voiceEnabled ? btnActive : btnIdle}`}
            title="Toggle voice output"
          >
            {voiceEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            <span>{voiceEnabled ? "Voice: On" : "Voice: Off"}</span>
          </button>

          <button
            type="button"
            onClick={onReset}
            className={`${btnBase} ${btnIdle}`}
            title="Reset simulated body & conversation"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset</span>
          </button>
        </div>
      ) : (
        <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/20 bg-amber-400/5 px-3 py-1 font-mono text-[11px] tracking-wider text-amber-200 xl:hidden">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400 shadow-[0_0_8px_#4ade80]" />
          <span>{clock}</span>
        </div>
      )}
    </header>
  );
}
