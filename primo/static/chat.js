const messagesEl = document.getElementById("messages");
const formEl = document.getElementById("chatForm");
const inputEl = document.getElementById("chatInput");
const sendBtn = document.getElementById("sendBtn");
const micBtn = document.getElementById("micBtn");
const cameraToggleBtn = document.getElementById("cameraToggleBtn");
const cameraCard = document.getElementById("cameraCard");
const cameraPreview = document.getElementById("cameraPreview");
const handsFreeBtn = document.getElementById("handsFreeBtn");
const voiceSelect = document.getElementById("voiceSelect");
const voiceToggleBtn = document.getElementById("voiceToggleBtn");
const rechargeBtn = document.getElementById("rechargeBtn");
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

// ---------------- Voice, Camera & Idle State ----------------
let voiceEnabled = localStorage.getItem("primo_voice") !== "off";
let selectedVoiceKey = localStorage.getItem("primo_voice_name") || "ana";
let handsFreeEnabled = false;
let cameraStream = null;
let currentMood = "neutral";
let currentAudio = null;
let currentAudioUrl = null;
let ttsRequestId = 0;
let selectedFallbackVoice = null;
let audioCtx = null;
let recognition = null;
let isListening = false;
let isBusy = false;
let lastInteractionAt = Date.now();
let isIdleSleepy = false;

const VOICE_PREVIEWS = {
  ana: "Hi! I am Primo, ready to hang out!",
  ava: "Hi! I am Primo, and I can speak multiple languages with you.",
  aria: "Hello! I am Primo, your companion AI agent.",
  maisie: "Hello there! Primo reporting for duty.",
  rosa: "Hi! I am Primo, glad to be here with you.",
  blessica: "Kumusta! Ako si Primo, handa na akong tumulong sa iyo.",
};

function touchActivity() {
  lastInteractionAt = Date.now();
  if (isIdleSleepy) {
    isIdleSleepy = false;
    faceStage.className = `face-stage mood-${currentMood}`;
    moodLabel.textContent = currentMood.toUpperCase();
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
  const maxW = 640;
  const scale = Math.min(1, maxW / vw);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(vw * scale);
  canvas.height = Math.round(vh * scale);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(cameraPreview, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.75);
}

cameraToggleBtn.addEventListener("click", toggleCamera);

// ---------------- Neural Voice & Fallback TTS ----------------
voiceSelect.value = selectedVoiceKey;
voiceSelect.addEventListener("change", () => {
  touchActivity();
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

function scheduleHandsFreeListen(delayMs = 450) {
  if (!handsFreeEnabled || !recognition || isBusy || isListening) return;
  setTimeout(() => {
    if (handsFreeEnabled && !isBusy && !isListening) {
      startListening();
    }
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
  utter.pitch = 1.12;
  utter.onstart = () => faceStage.classList.add("speaking");
  utter.onend = () => {
    faceStage.classList.remove("speaking");
    scheduleHandsFreeListen();
  };
  utter.onerror = () => {
    faceStage.classList.remove("speaking");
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
    currentAudio = new Audio(currentAudioUrl);
    currentAudio.onplay = () => faceStage.classList.add("speaking");
    currentAudio.onended = () => {
      stopSpeaking();
      scheduleHandsFreeListen();
    };
    currentAudio.onerror = () => {
      stopSpeaking();
      scheduleHandsFreeListen();
    };
    await currentAudio.play();
  } catch (err) {
    console.warn("Neural TTS unavailable, falling back to browser voice:", err);
    if (reqId === ttsRequestId) speakFallback(spoken);
  }
}

// Gentle Web Audio companion synth chirps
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

// ---------------- Speech-to-Text & Hands-Free Mode ----------------
const SpeechRecognitionClass =
  window.SpeechRecognition || window.webkitSpeechRecognition;

function startListening() {
  if (!recognition || isBusy || isListening) return;
  try {
    recognition.start();
  } catch (_err) {
    // Ignore if already active
  }
}

if (SpeechRecognitionClass) {
  recognition = new SpeechRecognitionClass();
  recognition.lang = selectedVoiceKey === "blessica" ? "fil-PH" : "en-US";
  recognition.interimResults = true;
  recognition.continuous = false;

  recognition.onstart = () => {
    touchActivity();
    isListening = true;
    micBtn.classList.add("listening");
    inputEl.placeholder = handsFreeEnabled
      ? "Hands-Free listening... speak anytime"
      : "Listening... speak now";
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
    inputEl.placeholder = "Talk to Primo or click the mic...";
    if (handsFreeEnabled && !isBusy && !currentAudio) {
      scheduleHandsFreeListen(500);
    }
  };
} else {
  micBtn.disabled = true;
  micBtn.title = "Voice input requires Chrome or Edge";
  handsFreeBtn.disabled = true;
  handsFreeBtn.title = "Hands-free requires Chrome or Edge";
}

micBtn.addEventListener("click", () => {
  touchActivity();
  if (!recognition || isBusy) return;
  stopSpeaking();
  if (isListening) {
    recognition.stop();
  } else {
    startListening();
  }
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
  }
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
  isIdleSleepy = false;

  faceStage.className = `face-stage mood-${currentMood}`;
  moodLabel.textContent = currentMood.toUpperCase();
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
  touchActivity();
  if (isListening && recognition) recognition.stop();
  stopSpeaking();

  const imageData = captureCameraFrame();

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
      body: JSON.stringify({ message: text, image_data: imageData }),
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
  touchActivity();
  stopSpeaking();
  const res = await fetch("/api/reset", { method: "POST" });
  if (res.ok) {
    const data = await res.json();
    updateState(data.state);
    messagesEl.innerHTML = "";
    addMessage("primo", "Fresh reboot! Ready to roll again.");
  }
});

// ---------------- Living Idle Companion Behaviors ----------------
setInterval(() => {
  if (Math.random() < 0.45) {
    faceStage.classList.add("blink");
    setTimeout(() => faceStage.classList.remove("blink"), 150);
  }
}, 3200);

setInterval(() => {
  if (isBusy || isListening || currentAudio) return;
  const idleSec = (Date.now() - lastInteractionAt) / 1000;

  if (idleSec >= 60) {
    if (!isIdleSleepy) {
      isIdleSleepy = true;
      faceStage.className = "face-stage mood-sleepy";
      moodLabel.textContent = "SLEEPY";
      headRig.style.transform = "translate(0px, 6px) rotate(-3deg)";
    }
    return;
  }

  // Subtle curious idle glance
  if (Math.random() < 0.55) {
    const dx = Math.round((Math.random() - 0.5) * 16);
    const dy = Math.round((Math.random() - 0.5) * 8);
    const rot = Math.round(dx * 0.35);
    headRig.style.transform = `translate(${dx}px, ${dy}px) rotate(${rot}deg)`;
  }
}, 7000);

updateVoiceButton();
updateHandsFreeButton();
loadState();
inputEl.focus();
