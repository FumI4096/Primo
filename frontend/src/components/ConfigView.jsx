import { useEffect, useState } from "react";
import {
  Activity,
  Camera,
  CheckCircle2,
  FolderLock,
  Headphones,
  Radio,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Volume2,
  Zap,
} from "lucide-react";

const VOICE_LIST = [
  { value: "ava", label: "Ava — Natural English (Default)" },
  { value: "emma", label: "Emma — Warm Conversational English" },
  { value: "andrew", label: "Andrew — Smooth JARVIS-Style English" },
  { value: "aria", label: "Aria — Expressive English" },
  { value: "sonia", label: "Sonia — Natural British English" },
];

const THINKING_LEVELS = [
  { value: "MINIMAL", desc: "Fastest responses, lowest reasoning overhead" },
  { value: "LOW", desc: "Balanced speed & tool accuracy (Recommended)" },
  { value: "MEDIUM", desc: "Deeper reasoning for complex research" },
  { value: "HIGH", desc: "Maximum reasoning depth (slower)" },
];

export default function ConfigView({
  selectedVoice,
  onChangeVoice,
  voiceEnabled,
  onToggleVoice,
  wakeWordOn,
  onToggleWakeWord,
  handsFree,
  onToggleHandsFree,
  cameraOn,
  onToggleCamera,
  canRecord,
  isBusy,
  onTriggerCheckin,
  onRecharge,
  onReset,
}) {
  const [cfg, setCfg] = useState(null);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");

  useEffect(() => {
    fetch("/api/config")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setCfg(data);
      })
      .catch(() => {});
  }, []);

  async function patchConfig(updates) {
    setSaving(true);
    setSavedMsg("");
    try {
      const res = await fetch("/api/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });
      if (res.ok) {
        const data = await res.json();
        setCfg(data.config);
        setSavedMsg("Settings applied live.");
        setTimeout(() => setSavedMsg(""), 2200);
      }
    } finally {
      setSaving(false);
    }
  }

  const toggleRowCls =
    "flex items-center justify-between gap-4 rounded-md border border-amber-400/15 bg-amber-400/5 px-3.5 py-2.5";

  return (
    <main className="mx-auto flex w-full max-w-[1040px] flex-1 flex-col gap-5 overflow-y-auto px-6 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-mono text-xl font-bold tracking-[0.14em] text-amber-400">
            SYSTEM CONFIGURATION
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Inspect and tune Primo&apos;s voice, interaction modes, reasoning behavior, and security shields.
          </p>
        </div>
        {savedMsg && (
          <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-400/10 px-3 py-1 font-mono text-xs text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {savedMsg}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {/* Voice & Interaction Options */}
        <section className="hud-panel flex flex-col gap-3 p-5">
          <div className="font-mono text-xs font-bold uppercase tracking-[0.14em] text-amber-400">
            01 // Voice &amp; Interaction
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
              Neural English Voice
            </label>
            <select
              value={selectedVoice}
              onChange={(e) => {
                onChangeVoice(e.target.value);
                patchConfig({ default_voice: e.target.value });
              }}
              className="cursor-pointer rounded-md border border-amber-400/30 bg-[#141821] px-3 py-2 text-sm text-gray-100 outline-none focus:border-amber-400"
            >
              {VOICE_LIST.map((v) => (
                <option key={v.value} value={v.value}>
                  {v.label}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500">
              Primo understands English, Filipino, and Taglish input, and always responds in natural English.
            </p>
          </div>

          <div className={toggleRowCls}>
            <div className="flex items-center gap-2.5">
              <Volume2 className="h-4 w-4 text-amber-300" />
              <div>
                <div className="text-sm font-medium text-gray-100">Voice Output &amp; Chirps</div>
                <div className="text-[11px] text-slate-400">Speak replies aloud and play companion audio cues</div>
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleVoice}
              className={`cursor-pointer rounded px-3 py-1 font-mono text-xs font-semibold ${
                voiceEnabled ? "bg-amber-400 text-gray-950" : "border border-amber-400/30 text-slate-400"
              }`}
            >
              {voiceEnabled ? "ON" : "OFF"}
            </button>
          </div>

          <div className={toggleRowCls}>
            <div className="flex items-center gap-2.5">
              <Radio className="h-4 w-4 text-amber-300" />
              <div>
                <div className="text-sm font-medium text-gray-100">Wake Word (&quot;Hey Primo&quot;)</div>
                <div className="text-[11px] text-slate-400">Stand by quietly until you call her name</div>
              </div>
            </div>
            <button
              type="button"
              disabled={!canRecord}
              onClick={onToggleWakeWord}
              className={`cursor-pointer rounded px-3 py-1 font-mono text-xs font-semibold disabled:opacity-40 ${
                wakeWordOn ? "bg-amber-400 text-gray-950" : "border border-amber-400/30 text-slate-400"
              }`}
            >
              {wakeWordOn ? "ON" : "OFF"}
            </button>
          </div>

          <div className={toggleRowCls}>
            <div className="flex items-center gap-2.5">
              <Headphones className="h-4 w-4 text-amber-300" />
              <div>
                <div className="text-sm font-medium text-gray-100">Hands-Free Conversation</div>
                <div className="text-[11px] text-slate-400">Auto-listen after replies with barge-in interruption</div>
              </div>
            </div>
            <button
              type="button"
              disabled={!canRecord}
              onClick={onToggleHandsFree}
              className={`cursor-pointer rounded px-3 py-1 font-mono text-xs font-semibold disabled:opacity-40 ${
                handsFree ? "bg-amber-400 text-gray-950" : "border border-amber-400/30 text-slate-400"
              }`}
            >
              {handsFree ? "ON" : "OFF"}
            </button>
          </div>

          <div className={toggleRowCls}>
            <div className="flex items-center gap-2.5">
              <Camera className="h-4 w-4 text-amber-300" />
              <div>
                <div className="text-sm font-medium text-gray-100">Webcam Vision</div>
                <div className="text-[11px] text-slate-400">Attach live camera frames when chatting</div>
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleCamera}
              className={`cursor-pointer rounded px-3 py-1 font-mono text-xs font-semibold ${
                cameraOn ? "bg-amber-400 text-gray-950" : "border border-amber-400/30 text-slate-400"
              }`}
            >
              {cameraOn ? "ON" : "OFF"}
            </button>
          </div>
        </section>

        {/* AI Brain & Reasoning Parameters */}
        <section className="hud-panel flex flex-col gap-4 p-5">
          <div className="flex items-center justify-between font-mono text-xs font-bold uppercase tracking-[0.14em] text-amber-400">
            <span>02 // AI Reasoning Parameters</span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] ${
                cfg?.api_key_configured
                  ? "border border-emerald-400/40 bg-emerald-400/10 text-emerald-300"
                  : "border border-red-400/40 bg-red-400/10 text-red-300"
              }`}
            >
              API KEY: {cfg?.api_key_configured ? "CONFIGURED" : "MISSING"}
            </span>
          </div>

          <div className="flex flex-col gap-2">
            <label className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
              Thinking Level
            </label>
            <div className="grid grid-cols-2 gap-2">
              {THINKING_LEVELS.map((lvl) => {
                const active = cfg?.thinking_level === lvl.value;
                return (
                  <button
                    key={lvl.value}
                    type="button"
                    disabled={saving || !cfg}
                    onClick={() => patchConfig({ thinking_level: lvl.value })}
                    className={`cursor-pointer rounded-md border p-2.5 text-left transition ${
                      active
                        ? "border-amber-400 bg-amber-400/15 text-amber-200"
                        : "border-amber-400/20 bg-[#141821] text-slate-300 hover:border-amber-400/50"
                    }`}
                  >
                    <div className="font-mono text-xs font-bold">{lvl.value}</div>
                    <div className="mt-0.5 text-[11px] text-slate-400">{lvl.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex justify-between font-mono text-[11px] uppercase tracking-wider text-slate-400">
              <span>Temperature (Creativity)</span>
              <span className="text-amber-200">{cfg ? cfg.temperature.toFixed(2) : "0.70"}</span>
            </div>
            <input
              type="range"
              min="0"
              max="1.5"
              step="0.1"
              disabled={saving || !cfg}
              value={cfg?.temperature ?? 0.7}
              onChange={(e) => setCfg((c) => (c ? { ...c, temperature: parseFloat(e.target.value) } : c))}
              onMouseUp={(e) => patchConfig({ temperature: parseFloat(e.target.value) })}
              onTouchEnd={(e) => patchConfig({ temperature: parseFloat(e.target.value) })}
              className="accent-amber-400 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-500">
              <span>0.0 Precise</span>
              <span>0.7 Balanced</span>
              <span>1.5 Expressive</span>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex justify-between font-mono text-[11px] uppercase tracking-wider text-slate-400">
              <span>Max Tool Steps Per Turn</span>
              <span className="text-amber-200">{cfg?.max_steps ?? 10} steps</span>
            </div>
            <input
              type="range"
              min="2"
              max="20"
              step="1"
              disabled={saving || !cfg}
              value={cfg?.max_steps ?? 10}
              onChange={(e) => setCfg((c) => (c ? { ...c, max_steps: parseInt(e.target.value, 10) } : c))}
              onMouseUp={(e) => patchConfig({ max_steps: parseInt(e.target.value, 10) })}
              onTouchEnd={(e) => patchConfig({ max_steps: parseInt(e.target.value, 10) })}
              className="accent-amber-400 cursor-pointer"
            />
          </div>
        </section>

        {/* Security Shields & Sandbox */}
        <section className="hud-panel flex flex-col gap-3 p-5">
          <div className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-[0.14em] text-amber-400">
            <ShieldCheck className="h-4 w-4" />
            <span>03 // Security &amp; File Sandbox</span>
          </div>

          <div className="grid grid-cols-1 gap-2 font-mono text-xs">
            <div className="flex justify-between rounded border border-amber-400/15 bg-amber-400/5 px-3 py-2">
              <span className="text-slate-300">Secret-File Guard (.env / keys)</span>
              <span className="text-emerald-400">ACTIVE</span>
            </div>
            <div className="flex justify-between rounded border border-amber-400/15 bg-amber-400/5 px-3 py-2">
              <span className="text-slate-300">SSRF Network Shield</span>
              <span className="text-emerald-400">ACTIVE</span>
            </div>
            <div className="flex justify-between rounded border border-amber-400/15 bg-amber-400/5 px-3 py-2">
              <span className="text-slate-300">Server Binding</span>
              <span className="text-amber-200">
                {cfg ? `${cfg.web_host}:${cfg.web_port}` : "127.0.0.1:8000"}
              </span>
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-slate-400">
              <FolderLock className="h-3.5 w-3.5 text-amber-300" />
              <span>Approved Read Folders (PRIMO_ALLOWED_DIRS)</span>
            </div>
            <div className="flex flex-col gap-1.5">
              {(cfg?.allowed_dirs || []).map((dir, i) => (
                <div
                  key={i}
                  className="break-all rounded border-l-2 border-amber-400 bg-[#0b0e14] px-3 py-1.5 font-mono text-xs text-slate-300"
                >
                  {dir}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* System Maintenance & Desk Buddy Autonomy */}
        <section className="hud-panel flex flex-col justify-between gap-4 p-5">
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-[0.14em] text-amber-400">
              <Activity className="h-4 w-4" />
              <span>04 // Desk Buddy Autonomy &amp; Controls</span>
            </div>

            <div className={toggleRowCls}>
              <div>
                <div className="text-sm font-medium text-gray-100">Proactive Desk Buddy</div>
                <div className="text-[11px] text-slate-400">
                  Alerts on high CPU/RAM, low laptop battery, and periodic wellness check-ins
                </div>
              </div>
              <button
                type="button"
                disabled={saving || !cfg}
                onClick={() => patchConfig({ proactive_enabled: !cfg?.proactive_enabled })}
                className={`cursor-pointer rounded px-3 py-1 font-mono text-xs font-semibold ${
                  cfg?.proactive_enabled
                    ? "bg-amber-400 text-gray-950"
                    : "border border-amber-400/30 text-slate-400"
                }`}
              >
                {cfg?.proactive_enabled ? "ON" : "OFF"}
              </button>
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                Check-in Interval
              </span>
              <div className="flex gap-1.5">
                {[15, 30, 45, 60].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    disabled={saving || !cfg}
                    onClick={() => patchConfig({ checkin_interval_min: mins })}
                    className={`cursor-pointer rounded border px-2.5 py-1 font-mono text-xs transition ${
                      cfg?.checkin_interval_min === mins
                        ? "border-amber-400 bg-amber-400/20 text-amber-200"
                        : "border-amber-400/20 bg-[#141821] text-slate-400 hover:border-amber-400/50"
                    }`}
                  >
                    {mins}m
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={isBusy}
              onClick={onTriggerCheckin}
              className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-amber-400/45 bg-amber-400/15 px-3.5 py-2 font-mono text-xs font-semibold uppercase tracking-wider text-amber-200 transition hover:bg-amber-400 hover:text-gray-950 disabled:opacity-40"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Test Check-In Now
            </button>

            <button
              type="button"
              onClick={onRecharge}
              className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-amber-400/30 bg-[#141821] px-3.5 py-2 font-mono text-xs font-semibold uppercase tracking-wider text-slate-200 transition hover:border-amber-400 hover:text-amber-200"
            >
              <Zap className="h-3.5 w-3.5 text-amber-300" />
              Recharge
            </button>

            <button
              type="button"
              onClick={onReset}
              className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-red-400/40 bg-red-500/10 px-3.5 py-2 font-mono text-xs font-semibold uppercase tracking-wider text-red-200 transition hover:bg-red-500 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Session
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}
