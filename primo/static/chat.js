const messagesEl = document.getElementById("messages");
const formEl = document.getElementById("chatForm");
const inputEl = document.getElementById("chatInput");
const sendBtn = document.getElementById("sendBtn");
const micBtn = document.getElementById("micBtn");
const voiceSelect = document.getElementById("voiceSelect");
const voiceToggleBtn = document.getElementById("voiceToggleBtn");
const resetBtn = document.getElementById("resetBtn");
const faceStage = document.getElementById("faceStage");
const headRig = document.getElementById("headRig");
const moodLabel = document.getElementById("moodLabel");
const headAngles = document.getElementById("headAngles");
const posLabel = document.getElementById("posLabel");
const rover = document.getElementById("rover");
const batteryText = document.getElementById("batteryText");
const batteryFill = document.getElementById("batteryFill");
const headingText = document.getElementById("headingText");
const memoryList = document.getElementById("memoryList");
const memoryCount = document.getElementById("memoryCount");

// ---------------- Voice & Sound State ----------------
let voiceEnabled = localStorage.getItem("primo_voice") !== "off";
let selectedVoiceKey = localStorage.getItem("primo_voice_name") || "ana";
let currentMood = "neutral";
let currentAudio = null;
let currentAudioUrl = null;
let ttsRequestId = 0;
let selectedFallbackVoice = null;
let audioCtx = null;
let recognition = null;
let isListening = false;
let isBusy = false;

const VOICE_PREVIEWS = {
  ana: "Hi! I am Primo, ready to hang out!",
  ava: "Hi! I am Primo, and I can speak multiple languages with you.",
  aria: "Hello! I am Primo, your companion AI agent.",
  maisie: "Hello there! Primo reporting for duty.",
  rosa: "Hi! I am Primo, glad to be here with you.",
  blessica: "Kumusta! Ako si Primo, handa na akong tumulong sa iyo.",
};

voiceSelect.value = selectedVoiceKey;
voiceSelect.addEventListener("change", () => {
  selectedVoiceKey = voiceSelect.value;
  localStorage.setItem("primo_voice_name", selectedVoiceKey);
  if (recognition) {
    recognition.lang = selectedVoiceKey === "blessica" ? "fil-PH" : "en-US";
  }
  if (voiceEnabled) {
    speakReply(VOICE_PREVIEWS[selectedVoiceKey] || "Hi! This is my new voice.", "happy");
  }
});

function updateVoiceButton() {
  voiceToggleBtn.textContent = voiceEnabled ? "Voice: On" : "Voice: Off";
  voiceToggleBtn.classList.toggle("active", voiceEnabled);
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
  faceStage.classList.remove("speaking");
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
  if (!("speechSynthesis" in window)) return;
  const utter = new SpeechSynthesisUtterance(spoken);
  if (!selectedFallbackVoice) selectedFallbackVoice = pickFallbackVoice();
  if (selectedFallbackVoice) utter.voice = selectedFallbackVoice;
  utter.rate = 1.04;
  utter.pitch = 1.12;
  utter.onstart = () => faceStage.classList.add("speaking");
  utter.onend = () => faceStage.classList.remove("speaking");
  utter.onerror = () => faceStage.classList.remove("speaking");
  window.speechSynthesis.speak(utter);
}

async function speakReply(text, mood = currentMood) {
  if (!voiceEnabled) return;
  const spoken = cleanTextForSpeech(text);
  if (!spoken) return;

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
    currentAudio = new Audio(currentAudioUrl);
    currentAudio.onplay = () => faceStage.classList.add("speaking");
    currentAudio.onended = () => stopSpeaking();
    currentAudio.onerror = () => stopSpeaking();
    await currentAudio.play();
  } catch (err) {
    console.warn("Neural TTS unavailable, falling back to browser voice:", err);
    if (reqId === ttsRequestId) speakFallback(spoken);
  }
}

// Gentle Web Audio companion synth chirps when Primo triggers play_sound()
function playCompanionChirp(soundName) {
  if (!voiceEnabled) return;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;

  if (!audioCtx) audioCtx = new AudioContextClass();
  if (audioCtx.state === "suspended") audioCtx.resume();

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

  let start = audioCtx.currentTime;
  notes.forEach(([freq, dur]) => {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.exponentialRampToValueAtTime(0.07, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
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

// ---------------- Speech-to-Text (Voice Input) ----------------
const SpeechRecognitionClass =
  window.SpeechRecognition || window.webkitSpeechRecognition;

if (SpeechRecognitionClass) {
  recognition = new SpeechRecognitionClass();
  recognition.lang = selectedVoiceKey === "blessica" ? "fil-PH" : "en-US";
  recognition.interimResults = true;
  recognition.continuous = false;

  recognition.onstart = () => {
    isListening = true;
    micBtn.classList.add("listening");
    inputEl.placeholder = "Listening... speak now";
  };

  recognition.onresult = (event) => {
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
    if (event.error !== "no-speech" && event.error !== "aborted") {
      addMessage("error", `Microphone error: ${event.error}`);
    }
  };

  recognition.onend = () => {
    isListening = false;
    micBtn.classList.remove("listening");
    inputEl.placeholder = "Talk to Primo or click the mic...";
  };
} else {
  micBtn.disabled = true;
  micBtn.title = "Voice input requires Chrome or Edge";
}

micBtn.addEventListener("click", () => {
  if (!recognition || isBusy) return;
  stopSpeaking();
  if (isListening) {
    recognition.stop();
  } else {
    try {
      recognition.start();
    } catch (_err) {
      // Ignore if already started
    }
  }
});

voiceToggleBtn.addEventListener("click", () => {
  voiceEnabled = !voiceEnabled;
  localStorage.setItem("primo_voice", voiceEnabled ? "on" : "off");
  if (!voiceEnabled) stopSpeaking();
  updateVoiceButton();
});

// ---------------- UI & Chat Logic ----------------
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function formatBasicMarkdown(text) {
  let safe = escapeHtml(text);
  safe = safe.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  safe = safe.replace(
    /`([^`]+)`/g,
    "<code style='background:#232834;padding:1px 5px;border-radius:4px;'>$1</code>"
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

  faceStage.className = `face-stage mood-${currentMood}`;
  moodLabel.textContent = (b.eye_mood || "neutral").toUpperCase();
  headAngles.textContent = `${b.head_pan}°, ${b.head_tilt}°`;

  const panPx = (b.head_pan / 90) * 18;
  const tiltPx = -(b.head_tilt / 45) * 10;
  const tiltRot = (b.head_pan / 90) * 8;
  headRig.style.transform = `translate(${panPx}px, ${tiltPx}px) rotate(${tiltRot}deg)`;

  const leftPct = 50 + (b.x_cm / limit) * 42;
  const topPct = 50 - (b.y_cm / limit) * 42;
  rover.style.left = `${Math.max(8, Math.min(92, leftPct))}%`;
  rover.style.top = `${Math.max(8, Math.min(92, topPct))}%`;
  rover.style.transform = `translate(-50%, -50%) rotate(${b.heading_deg}deg)`;
  posLabel.textContent = `(${b.x_cm.toFixed(0)}, ${b.y_cm.toFixed(0)}) cm`;

  batteryText.textContent = `${b.battery_pct.toFixed(1)}%`;
  batteryFill.style.width = `${Math.max(0, Math.min(100, b.battery_pct))}%`;
  headingText.textContent = `${b.heading_deg.toFixed(0)}°`;

  const mems = state.memories || [];
  memoryCount.textContent = String(mems.length);
  if (mems.length === 0) {
    memoryList.innerHTML = `<div style="color:var(--muted); font-size:0.78rem;">No memories saved yet.</div>`;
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

async function sendMessage(text) {
  if (!text.trim() || isBusy) return;
  if (isListening && recognition) recognition.stop();
  stopSpeaking();

  isBusy = true;
  addMessage("user", text);
  inputEl.value = "";
  inputEl.disabled = true;
  sendBtn.disabled = true;
  micBtn.disabled = true;
  faceStage.classList.add("thinking");

  const thinkingEl = addMessage("primo", "Thinking...");

  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: text }),
    });
    const data = await res.json();
    thinkingEl.remove();

    if (!res.ok) {
      addMessage("error", `Oops! ${data.detail || "Something went wrong."}`);
    } else {
      updateState(data.state);
      addMessage("primo", data.reply, data.actions || []);
      playActionsAudio(data.actions || []);
      speakReply(data.reply);
    }
  } catch (err) {
    thinkingEl.remove();
    addMessage("error", `Connection error: ${err.message}`);
  } finally {
    isBusy = false;
    faceStage.classList.remove("thinking");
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
  stopSpeaking();
  const res = await fetch("/api/reset", { method: "POST" });
  if (res.ok) {
    const data = await res.json();
    updateState(data.state);
    messagesEl.innerHTML = "";
    addMessage("primo", "Fresh reboot! Ready to roll again.");
  }
});

setInterval(() => {
  if (Math.random() < 0.45) {
    faceStage.classList.add("blink");
    setTimeout(() => faceStage.classList.remove("blink"), 150);
  }
}, 3200);

updateVoiceButton();
loadState();
inputEl.focus();
