// Primo — Unified Golden-Amber JARVIS HUD (Stage 1 Audio-Reactive Core + Stage 2 Live SSE Showcase)
const hudClock = document.getElementById("hudClock");
const messagesEl = document.getElementById("messages");
const formEl = document.getElementById("chatForm");
const inputEl = document.getElementById("chatInput");
const sendBtn = document.getElementById("sendBtn");
const micBtn = document.getElementById("micBtn");
const micLangBtn = document.getElementById("micLangBtn");
const cameraToggleBtn = document.getElementById("cameraToggleBtn");
const cameraCard = document.getElementById("cameraCard");
const cameraPreview = document.getElementById("cameraPreview");
const handsFreeBtn = document.getElementById("handsFreeBtn");
const voiceSelect = document.getElementById("voiceSelect");
const voiceToggleBtn = document.getElementById("voiceToggleBtn");
const rechargeBtn = document.getElementById("rechargeBtn");
const resetBtn = document.getElementById("resetBtn");

const jarvisCore = document.getElementById("jarvisCore");
const jarvisRings = document.getElementById("jarvisRings");
const coreAura = document.getElementById("coreAura");
const faceStage = document.getElementById("faceStage");
const headRig = document.getElementById("headRig");
const faceLenses = Array.from(faceStage.querySelectorAll(".lens"));
const moodLabel = document.getElementById("moodLabel");
const actionTicker = document.getElementById("actionTicker");

const posLabel = document.getElementById("posLabel");
const rover = document.getElementById("rover");
const batteryText = document.getElementById("batteryText");
const batteryFill = document.getElementById("batteryFill");
const headingText = document.getElementById("headingText");
const memoryList = document.getElementById("memoryList");
const memoryCount = document.getElementById("memoryCount");

const showcasePanel = document.getElementById("showcasePanel");
const showcaseTitle = document.getElementById("showcaseTitle");
const showcaseBody = document.getElementById("showcaseBody");
const showcaseClearBtn = document.getElementById("showcaseClearBtn");
const audioStatusTag = document.getElementById("audioStatusTag");
const neuralBars = Array.from(document.querySelectorAll("#neuralBars span"));

const STANDBY_SHOWCASE_HTML = showcaseBody.innerHTML;

// ---------------- State ----------------
let voiceEnabled = localStorage.getItem("primo_voice") !== "off";
let selectedVoiceKey = localStorage.getItem("primo_voice_name") || "ava";
let micLang = localStorage.getItem("primo_mic_lang") || "en-US";
let handsFreeEnabled = false;
let cameraStream = null;
let currentMood = "neutral";
let currentAudio = null;
let currentAudioUrl = null;
let ttsRequestId = 0;
let selectedFallbackVoice = null;
let recognition = null;
let isListening = false;
let isBusy = false;
let lastInteractionAt = Date.now();
let isIdleSleepy = false;

// Web Audio AnalyserNode for 60fps audio-reactive JARVIS core & neural bars
let audioCtx = null;
let analyser = null;
let freqData = null;
let isAudioReactive = false;
let audioAnimFrame = null;

const VOICE_PREVIEWS = {
  ava: "Hi! I am Primo. Kumusta? I can speak English and Filipino with you!",
  blessica: "Kumusta! Ako si Primo, handa na akong tumulong sa iyo.",
  ana: "Hi! I am Primo, ready to hang out!",
  aria: "Hello! I am Primo, your companion AI agent.",
  maisie: "Hello there! Primo reporting for duty.",
  rosa: "Hi! I am Primo, glad to be here with you.",
};

// ---------------- Live HUD Clock ----------------
function updateClock() {
  hudClock.textContent = new Date().toTimeString().slice(0, 8);
}
updateClock();
setInterval(updateClock, 1000);

function touchActivity() {
  lastInteractionAt = Date.now();
  if (isIdleSleepy) {
    isIdleSleepy = false;
    faceStage.className = `core-face mood-${currentMood}`;
    moodLabel.textContent = `STATE // ${currentMood.toUpperCase()}`;
  }
}

function setTicker(text) {
  actionTicker.textContent = text;
}

// ---------------- Stage 1: Audio-Reactive JARVIS Core ----------------
function ensureAudioContext() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!audioCtx) audioCtx = new AudioContextClass();
  if (audioCtx.state === "suspended") audioCtx.resume();
  return audioCtx;
}

function startAudioReactiveLoop() {
  isAudioReactive = true;
  audioStatusTag.textContent = "VOICE ACTIVE";

  function frame() {
    if (!isAudioReactive || !analyser || !freqData) {
      resetAudioVisuals();
      return;
    }
    analyser.getByteFrequencyData(freqData);

    // Compute normalized voice energy (0.0 .. 1.0)
    let sum = 0;
    const bins = Math.min(32, freqData.length);
    for (let i = 0; i < bins; i++) sum += freqData[i];
    const energy = sum / (bins * 255);

    // Scale JARVIS rings and golden aura with every syllable
    const ringScale = 1 + energy * 0.14;
    const auraScale = 0.95 + energy * 0.55;
    jarvisRings.style.transform = `scale(${ringScale.toFixed(3)})`;
    coreAura.style.transform = `scale(${auraScale.toFixed(3)})`;
    coreAura.style.opacity = String(Math.min(1, 0.45 + energy * 0.9));

    // Drive 16 neural equalizer bars directly from live frequency bins
    const step = Math.max(1, Math.floor(bins / neuralBars.length));
    neuralBars.forEach((bar, idx) => {
      const val = freqData[idx * step] / 255;
      const pct = Math.max(12, Math.round(14 + val * 86));
      bar.style.height = `${pct}%`;
      bar.style.opacity = String(Math.max(0.45, Math.min(1, 0.35 + val)));
    });

    audioAnimFrame = requestAnimationFrame(frame);
  }
  audioAnimFrame = requestAnimationFrame(frame);
}

function resetAudioVisuals() {
  isAudioReactive = false;
  if (audioAnimFrame) {
    cancelAnimationFrame(audioAnimFrame);
    audioAnimFrame = null;
  }
  jarvisRings.style.transform = "scale(1)";
  coreAura.style.transform = "scale(1)";
  coreAura.style.opacity = "0.65";
  audioStatusTag.textContent = isBusy ? "COMPUTING" : "IDLE";
  neuralBars.forEach((bar) => {
    bar.style.height = "18%";
    bar.style.opacity = "0.5";
  });
}

// Gentle ambient wave on neural bars when idle or thinking
setInterval(() => {
  if (isAudioReactive) return;
  neuralBars.forEach((bar, i) => {
    const base = isBusy ? 36 : 14;
    const amp = isBusy ? 54 : 20;
    const wave = Math.abs(Math.sin(Date.now() / (isBusy ? 180 : 650) + i * 0.55));
    bar.style.height = `${Math.round(base + wave * amp)}%`;
    bar.style.opacity = isBusy ? "0.9" : "0.45";
  });
}, 140);

// ---------------- Cursor-Tracking Companion Eyes ----------------
window.addEventListener("mousemove", (e) => {
  if (isIdleSleepy) return;
  const stageRect = faceStage.getBoundingClientRect();
  const stageCx = stageRect.left + stageRect.width / 2;
  const stageCy = stageRect.top + stageRect.height / 2;

  const normX = Math.max(-1, Math.min(1, (e.clientX - stageCx) / (window.innerWidth * 0.45)));
  const normY = Math.max(-1, Math.min(1, (e.clientY - stageCy) / (window.innerHeight * 0.45)));
  headRig.style.transform = `translate(${normX * 7}px, ${normY * 4}px) rotate(${normX * 3.5}deg)`;

  faceLenses.forEach((lens) => {
    const pupil = lens.querySelector(".pupil");
    const rect = lens.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    const angle = Math.atan2(dy, dx);
    const dist = Math.min(6, Math.hypot(dx, dy) / 26);
    pupil.style.transform = `translate(${Math.cos(angle) * dist}px, ${Math.sin(angle) * dist}px)`;
  });
});

document.addEventListener("mouseleave", () => {
  headRig.style.transform = "translate(0px, 0px) rotate(0deg)";
  faceLenses.forEach((lens) => {
    lens.querySelector(".pupil").style.transform = "translate(0px, 0px)";
  });
});

// ---------------- Stage 2: Holographic Showcase Renderer ----------------
function triggerShowcaseFlash() {
  showcasePanel.classList.remove("flash");
  void showcasePanel.offsetWidth;
  showcasePanel.classList.add("flash");
}

function clearShowcase() {
  showcaseTitle.textContent = "Holographic Showcase";
  showcaseBody.innerHTML = STANDBY_SHOWCASE_HTML;
  showcaseClearBtn.classList.add("hidden");
}

showcaseClearBtn.addEventListener("click", () => {
  touchActivity();
  clearShowcase();
});

function renderShowcase(data) {
  if (!data || !data.kind) return;
  showcaseTitle.textContent = data.title || "Holographic Showcase";
  showcaseClearBtn.classList.remove("hidden");
  triggerShowcaseFlash();

  if (data.kind === "search_results") {
    const items = data.items || [];
    if (!items.length) {
      showcaseBody.innerHTML = `<div class="hud-empty">No web results returned.</div>`;
      return;
    }
    showcaseBody.innerHTML = items
      .map(
        (item) => `
          <a class="showcase-card" href="${escapeAttr(item.url)}" target="_blank" rel="noopener noreferrer">
            <div class="showcase-card-title">${escapeHtml(item.title || "Untitled")}</div>
            <div class="showcase-card-url mono">${escapeHtml(item.url || "")}</div>
            <div class="showcase-card-snippet">${escapeHtml(item.snippet || "")}</div>
          </a>`
      )
      .join("");
    return;
  }

  if (data.kind === "webpage") {
    showcaseBody.innerHTML = `
      <a class="showcase-card" href="${escapeAttr(data.url)}" target="_blank" rel="noopener noreferrer">
        <div class="showcase-card-title">Open Source Webpage &rarr;</div>
        <div class="showcase-card-url mono">${escapeHtml(data.url || "")}</div>
      </a>
      <pre class="showcase-code">${escapeHtml(data.content || "")}</pre>
    `;
    return;
  }

  if (data.kind === "file") {
    showcaseBody.innerHTML = `
      <div class="hud-tag mono">TOTAL LINES: ${Number(data.total_lines || 0)}</div>
      <pre class="showcase-code">${escapeHtml(data.content || "")}</pre>
    `;
    return;
  }

  if (data.kind === "file_list") {
    const entries = data.entries || [];
    showcaseBody.innerHTML = `
      <div class="showcase-file-grid">
        ${entries.map((e) => `<div class="showcase-file-row">${escapeHtml(e)}</div>`).join("")}
      </div>
    `;
    return;
  }

  if (data.kind === "file_matches") {
    const matches = data.matches || [];
    if (!matches.length) {
      showcaseBody.innerHTML = `<div class="hud-empty">No matching lines found.</div>`;
      return;
    }
    showcaseBody.innerHTML = matches
      .map(
        (m) => `
          <div class="showcase-card">
            <div class="showcase-card-title mono">${escapeHtml(m.file)}:${Number(m.line)}</div>
            <div class="showcase-card-snippet mono">${escapeHtml(m.snippet)}</div>
          </div>`
      )
      .join("");
    return;
  }

  if (data.kind === "camera" && data.image_data) {
    showcaseBody.innerHTML = `
      <img class="showcase-image" src="${escapeAttr(data.image_data)}" alt="Primo captured frame" />
      <div class="hud-empty mono">Optical snapshot analyzed by Primo.</div>
    `;
  }
}

// ---------------- Webcam Vision ----------------
async function toggleCamera() {
  touchActivity();
  if (cameraStream) {
    cameraStream.getTracks().forEach((t) => t.stop());
    cameraStream = null;
    cameraPreview.srcObject = null;
    cameraCard.classList.add("hidden");
    cameraToggleBtn.textContent = "Camera: Off";
    cameraToggleBtn.classList.remove("active");
    return;
  }

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    addMessage("error", "Webcam is not supported in this browser.");
    return;
  }

  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    });
    cameraPreview.srcObject = cameraStream;
    cameraCard.classList.remove("hidden");
    cameraToggleBtn.textContent = "Camera: On";
    cameraToggleBtn.classList.add("active");
  } catch (err) {
    addMessage("error", `Camera error: ${err.message}`);
  }
}

function captureCameraFrame() {
  if (!cameraStream || cameraPreview.readyState < 2) return null;
  const vw = cameraPreview.videoWidth || 640;
  const vh = cameraPreview.videoHeight || 480;
  const scale = Math.min(1, 640 / vw);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(vw * scale);
  canvas.height = Math.round(vh * scale);
  canvas.getContext("2d").drawImage(cameraPreview, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.75);
}

cameraToggleBtn.addEventListener("click", toggleCamera);

// ---------------- Neural Voice, Mic Language & Hands-Free ----------------
function updateMicLangButton() {
  const isFil = micLang === "fil-PH";
  micLangBtn.textContent = isFil ? "Mic: FIL" : "Mic: EN";
  micLangBtn.classList.toggle("active", isFil);
  if (recognition) recognition.lang = micLang;
}

micLangBtn.addEventListener("click", () => {
  touchActivity();
  micLang = micLang === "fil-PH" ? "en-US" : "fil-PH";
  localStorage.setItem("primo_mic_lang", micLang);
  updateMicLangButton();
});

voiceSelect.value = selectedVoiceKey;
voiceSelect.addEventListener("change", () => {
  touchActivity();
  selectedVoiceKey = voiceSelect.value;
  localStorage.setItem("primo_voice_name", selectedVoiceKey);
  if (selectedVoiceKey === "blessica") {
    micLang = "fil-PH";
    localStorage.setItem("primo_mic_lang", micLang);
    updateMicLangButton();
  }
  if (voiceEnabled) {
    speakReply(VOICE_PREVIEWS[selectedVoiceKey] || "Hi! This is my new voice.", "happy");
  }
});

function updateVoiceButton() {
  voiceToggleBtn.textContent = voiceEnabled ? "Voice: On" : "Voice: Off";
  voiceToggleBtn.classList.toggle("active", voiceEnabled);
}

function updateHandsFreeButton() {
  handsFreeBtn.textContent = handsFreeEnabled ? "Hands-Free: On" : "Hands-Free: Off";
  handsFreeBtn.classList.toggle("active", handsFreeEnabled);
}

function pickFallbackVoice() {
  if (!("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  return voices.find((v) => v.lang.toLowerCase().startsWith("en")) || voices[0] || null;
}

if ("speechSynthesis" in window) {
  selectedFallbackVoice = pickFallbackVoice();
  window.speechSynthesis.onvoiceschanged = () => {
    selectedFallbackVoice = pickFallbackVoice();
  };
}

function stopSpeaking() {
  resetAudioVisuals();
  if (currentAudio) {
    currentAudio.pause();
    currentAudio = null;
  }
  if (currentAudioUrl) {
    URL.revokeObjectURL(currentAudioUrl);
    currentAudioUrl = null;
  }
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

function scheduleHandsFreeListen(delayMs = 450) {
  if (!handsFreeEnabled || !recognition || isBusy || isListening) return;
  setTimeout(() => {
    if (handsFreeEnabled && !isBusy && !isListening) startListening();
  }, delayMs);
}

function cleanTextForSpeech(text) {
  return String(text)
    .replace(/https?:\/\/\S+/g, "a link")
    .replace(/```[\s\S]*?```/g, "code block")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\*[^*]+\*/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function speakFallback(spoken) {
  if (!("speechSynthesis" in window)) {
    scheduleHandsFreeListen();
    return;
  }
  const utter = new SpeechSynthesisUtterance(spoken);
  if (!selectedFallbackVoice) selectedFallbackVoice = pickFallbackVoice();
  if (selectedFallbackVoice) utter.voice = selectedFallbackVoice;
  utter.rate = 1.04;
  utter.pitch = 1.1;
  utter.onstart = () => setTicker("SPEAKING");
  utter.onend = () => {
    setTicker("AWAITING INPUT");
    scheduleHandsFreeListen();
  };
  utter.onerror = () => {
    setTicker("AWAITING INPUT");
    scheduleHandsFreeListen();
  };
  window.speechSynthesis.speak(utter);
}

async function speakReply(text, mood = currentMood) {
  if (!voiceEnabled) {
    scheduleHandsFreeListen();
    return;
  }
  const spoken = cleanTextForSpeech(text);
  if (!spoken) {
    scheduleHandsFreeListen();
    return;
  }

  stopSpeaking();
  const reqId = ++ttsRequestId;
  try {
    const res = await fetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: spoken,
        voice: selectedVoiceKey,
        mood: mood || "neutral",
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const blob = await res.blob();
    if (!voiceEnabled || reqId !== ttsRequestId) return;

    currentAudioUrl = URL.createObjectURL(blob);
    const audio = new Audio(currentAudioUrl);
    currentAudio = audio;

    // Wire audio into Web Audio API AnalyserNode for 60fps audio-reactive JARVIS core
    const ctx = ensureAudioContext();
    if (ctx) {
      const source = ctx.createMediaElementSource(audio);
      analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.72;
      freqData = new Uint8Array(analyser.frequencyBinCount);
      source.connect(analyser);
      analyser.connect(ctx.destination);
    }

    audio.onplay = () => {
      setTicker("SPEAKING");
      if (analyser) startAudioReactiveLoop();
    };
    audio.onended = () => {
      stopSpeaking();
      setTicker("AWAITING INPUT");
      scheduleHandsFreeListen();
    };
    audio.onerror = () => {
      stopSpeaking();
      setTicker("AWAITING INPUT");
      scheduleHandsFreeListen();
    };
    await audio.play();
  } catch (err) {
    console.warn("Neural TTS unavailable, using fallback:", err);
    if (reqId === ttsRequestId) speakFallback(spoken);
  }
}

function playCompanionChirp(soundName) {
  if (!voiceEnabled) return;
  const ctx = ensureAudioContext();
  if (!ctx) return;

  const patterns = {
    happy_chirp:   [[587, 0.08], [880, 0.11]],
    curious_beep:  [[440, 0.09], [554, 0.12]],
    sad_whir:      [[420, 0.12], [310, 0.16]],
    excited_trill: [[659, 0.07], [880, 0.07], [1174, 0.1]],
    sleepy_hum:    [[293, 0.18], [246, 0.22]],
    alert_boop:    [[740, 0.08], [740, 0.08]],
  };
  const notes = patterns[soundName];
  if (!notes) return;

  let start = ctx.currentTime;
  notes.forEach(([freq, dur]) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.exponentialRampToValueAtTime(0.065, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + dur + 0.02);
    start += dur + 0.03;
  });
}

function playActionsAudio(actions) {
  if (!actions || !actions.length) return;
  for (const act of actions) {
    const match = act.match(/Played sound:\s*\*([a-z_]+)\*/i);
    if (match) {
      playCompanionChirp(match[1].toLowerCase());
      break;
    }
  }
}

// ---------------- Speech Recognition ----------------
const SpeechRecognitionClass =
  window.SpeechRecognition || window.webkitSpeechRecognition;

function startListening() {
  if (!recognition || isBusy || isListening) return;
  try {
    recognition.lang = micLang;
    recognition.start();
  } catch (_err) {
    // Ignore if already started
  }
}

if (SpeechRecognitionClass) {
  recognition = new SpeechRecognitionClass();
  recognition.lang = micLang;
  recognition.interimResults = true;
  recognition.continuous = false;

  recognition.onstart = () => {
    touchActivity();
    isListening = true;
    micBtn.classList.add("listening");
    setTicker(handsFreeEnabled ? "HANDS-FREE LISTENING" : "LISTENING");
    inputEl.placeholder = `Listening (${micLang === "fil-PH" ? "Filipino" : "English"})...`;
  };

  recognition.onresult = (event) => {
    touchActivity();
    let transcript = "";
    let isFinal = false;
    for (let i = event.resultIndex; i < event.results.length; i++) {
      transcript += event.results[i][0].transcript;
      if (event.results[i].isFinal) isFinal = true;
    }
    inputEl.value = transcript.trim();
    if (isFinal && inputEl.value) {
      sendMessage(inputEl.value);
    }
  };

  recognition.onerror = (event) => {
    if (event.error === "not-allowed" || event.error === "service-not-allowed") {
      handsFreeEnabled = false;
      updateHandsFreeButton();
      addMessage("error", "Microphone permission denied.");
    } else if (event.error !== "no-speech" && event.error !== "aborted") {
      addMessage("error", `Microphone error: ${event.error}`);
    }
  };

  recognition.onend = () => {
    isListening = false;
    micBtn.classList.remove("listening");
    inputEl.placeholder = "Speak or type to Primo (English / Filipino)...";
    if (!isBusy && !currentAudio) setTicker("AWAITING INPUT");
    if (handsFreeEnabled && !isBusy && !currentAudio) {
      scheduleHandsFreeListen(500);
    }
  };
} else {
  micBtn.disabled = true;
  handsFreeBtn.disabled = true;
  micLangBtn.disabled = true;
}

micBtn.addEventListener("click", () => {
  touchActivity();
  if (!recognition || isBusy) return;
  stopSpeaking();
  if (isListening) recognition.stop();
  else startListening();
});

handsFreeBtn.addEventListener("click", () => {
  touchActivity();
  if (!recognition) return;
  handsFreeEnabled = !handsFreeEnabled;
  if (handsFreeEnabled) {
    if (!voiceEnabled) {
      voiceEnabled = true;
      localStorage.setItem("primo_voice", "on");
      updateVoiceButton();
    }
    stopSpeaking();
    startListening();
  } else if (isListening) {
    recognition.stop();
  }
  updateHandsFreeButton();
});

voiceToggleBtn.addEventListener("click", () => {
  touchActivity();
  voiceEnabled = !voiceEnabled;
  localStorage.setItem("primo_voice", voiceEnabled ? "on" : "off");
  if (!voiceEnabled) stopSpeaking();
  updateVoiceButton();
});

// ---------------- Manual Body Controls & Recharge ----------------
async function manualMove(direction) {
  touchActivity();
  setTicker(`MANUAL DRIVE // ${direction.toUpperCase()}`);
  try {
    const res = await fetch("/api/body/move", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ direction, duration_sec: 0.6, speed: 65 }),
    });
    if (res.ok) {
      const data = await res.json();
      updateState(data.state);
    } else {
      const err = await res.json();
      addMessage("error", err.detail || "Could not move.");
    }
  } catch (err) {
    console.error("Move error:", err);
  }
}

document.querySelectorAll(".dpad-btn").forEach((btn) => {
  btn.addEventListener("click", () => manualMove(btn.dataset.dir));
});

window.addEventListener("keydown", (e) => {
  if (document.activeElement === inputEl || document.activeElement === voiceSelect) return;
  const keyMap = {
    ArrowUp: "forward",
    ArrowDown: "backward",
    ArrowLeft: "spin_left",
    ArrowRight: "spin_right",
  };
  const dir = keyMap[e.key];
  if (dir) {
    e.preventDefault();
    manualMove(dir);
  }
});

rechargeBtn.addEventListener("click", async () => {
  touchActivity();
  const res = await fetch("/api/body/recharge", { method: "POST" });
  if (res.ok) {
    const data = await res.json();
    updateState(data.state);
    playCompanionChirp("happy_chirp");
    setTicker("POWER CELL RECHARGED");
  }
});

// ---------------- Helpers & State Sync ----------------
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeAttr(str) {
  return escapeHtml(str).replace(/"/g, "&quot;");
}

function formatBasicMarkdown(text) {
  let safe = escapeHtml(text);
  safe = safe.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  safe = safe.replace(
    /`([^`]+)`/g,
    "<code style='background:#10141c;padding:1px 5px;border-radius:4px;'>$1</code>"
  );
  return safe;
}

function addMessage(role, text, actions = []) {
  const wrap = document.createElement("div");
  wrap.className = `msg ${role}`;

  if (actions && actions.length > 0) {
    const row = document.createElement("div");
    row.className = "actions-row";
    actions.forEach((act) => {
      const chip = document.createElement("span");
      chip.className = "action-chip";
      chip.textContent = act;
      row.appendChild(chip);
    });
    wrap.appendChild(row);
  }

  const bubble = document.createElement("div");
  bubble.className = "bubble";
  bubble.innerHTML = role === "primo" ? formatBasicMarkdown(text) : escapeHtml(text);
  wrap.appendChild(bubble);

  messagesEl.appendChild(wrap);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  return wrap;
}

function updateState(state) {
  if (!state) return;

  const b = state.body;
  const limit = state.room_limit_cm || 200;
  currentMood = b.eye_mood || "neutral";
  isIdleSleepy = false;

  faceStage.className = `core-face mood-${currentMood}`;
  moodLabel.textContent = `STATE // ${currentMood.toUpperCase()}`;

  const leftPct = 50 + (b.x_cm / limit) * 42;
  const topPct = 50 - (b.y_cm / limit) * 42;
  rover.style.left = `${Math.max(8, Math.min(92, leftPct))}%`;
  rover.style.top = `${Math.max(8, Math.min(92, topPct))}%`;
  rover.style.transform = `translate(-50%, -50%) rotate(${b.heading_deg}deg)`;
  posLabel.textContent = `(${b.x_cm.toFixed(0)}, ${b.y_cm.toFixed(0)}) cm`;

  batteryText.textContent = `${b.battery_pct.toFixed(0)}%`;
  batteryFill.style.width = `${Math.max(0, Math.min(100, b.battery_pct))}%`;
  headingText.textContent = `HDG ${b.heading_deg.toFixed(0)}°`;

  const mems = state.memories || [];
  memoryCount.textContent = String(mems.length);
  if (mems.length === 0) {
    memoryList.innerHTML = `<div class="hud-empty">No memories retained yet.</div>`;
  } else {
    memoryList.innerHTML = mems
      .map((m) => `<div class="memory-item">${escapeHtml(m)}</div>`)
      .join("");
  }
}

async function loadState() {
  try {
    const res = await fetch("/api/state");
    if (res.ok) updateState(await res.json());
  } catch (err) {
    console.error("Failed to load state:", err);
  }
}

// ---------------- Live SSE Streaming Chat ----------------
async function sendMessage(text) {
  if (!text.trim() || isBusy) return;
  touchActivity();
  if (isListening && recognition) recognition.stop();
  stopSpeaking();

  const imageData = captureCameraFrame();

  isBusy = true;
  jarvisCore.classList.add("busy");
  audioStatusTag.textContent = "COMPUTING";
  setTicker("PROCESSING REQUEST");
  addMessage("user", text);
  inputEl.value = "";
  inputEl.disabled = true;
  sendBtn.disabled = true;
  micBtn.disabled = true;

  const thinkingEl = addMessage("primo", "Processing...");

  try {
    const res = await fetch("/api/chat/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: text, image_data: imageData }),
    });
    if (!res.ok || !res.body) {
      throw new Error(`HTTP ${res.status}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const chunks = buffer.split("\n\n");
      buffer = chunks.pop() || "";

      for (const chunk of chunks) {
        const line = chunk.trim();
        if (!line.startsWith("data:")) continue;
        const evt = JSON.parse(line.slice(5).trim());

        if (evt.type === "phase" || evt.type === "tool_start") {
          setTicker(evt.label || "WORKING");
          thinkingEl.querySelector(".bubble").textContent = `${evt.label || "Working"}...`;
        } else if (evt.type === "showcase") {
          renderShowcase(evt.showcase);
        } else if (evt.type === "done") {
          thinkingEl.remove();
          updateState(evt.state);
          addMessage("primo", evt.reply, evt.actions || []);
          playActionsAudio(evt.actions || []);
          speakReply(evt.reply);
        } else if (evt.type === "error") {
          thinkingEl.remove();
          addMessage("error", `Error: ${evt.detail || "Something went wrong."}`);
          setTicker("ERROR // RECOVERED");
        }
      }
    }
  } catch (err) {
    thinkingEl.remove();
    addMessage("error", `Connection error: ${err.message}`);
    setTicker("OFFLINE");
  } finally {
    isBusy = false;
    jarvisCore.classList.remove("busy");
    if (!isAudioReactive) audioStatusTag.textContent = "IDLE";
    inputEl.disabled = false;
    sendBtn.disabled = false;
    if (recognition) micBtn.disabled = false;
    inputEl.focus();
  }
}

formEl.addEventListener("submit", (e) => {
  e.preventDefault();
  sendMessage(inputEl.value);
});

document.querySelectorAll(".chip-btn").forEach((btn) => {
  btn.addEventListener("click", () => sendMessage(btn.dataset.prompt));
});

resetBtn.addEventListener("click", async () => {
  touchActivity();
  stopSpeaking();
  clearShowcase();
  const res = await fetch("/api/reset", { method: "POST" });
  if (res.ok) {
    const data = await res.json();
    updateState(data.state);
    messagesEl.innerHTML = "";
    addMessage("primo", "Systems rebooted. Ready when you are.");
    setTicker("SYSTEMS NOMINAL");
  }
});

// ---------------- Idle Behaviors ----------------
setInterval(() => {
  if (Math.random() < 0.45) {
    faceStage.classList.add("blink");
    setTimeout(() => faceStage.classList.remove("blink"), 140);
  }
}, 3200);

setInterval(() => {
  if (isBusy || isListening || currentAudio) return;
  const idleSec = (Date.now() - lastInteractionAt) / 1000;
  if (idleSec >= 60 && !isIdleSleepy) {
    isIdleSleepy = true;
    faceStage.className = "core-face mood-sleepy";
    moodLabel.textContent = "STATE // SLEEPY";
    setTicker("LOW POWER STANDBY");
  }
}, 6000);

updateVoiceButton();
updateHandsFreeButton();
updateMicLangButton();
loadState();
inputEl.focus();
