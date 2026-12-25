const messagesEl = document.getElementById("messages");
const formEl = document.getElementById("chatForm");
const inputEl = document.getElementById("chatInput");
const sendBtn = document.getElementById("sendBtn");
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

  faceStage.className = `face-stage mood-${b.eye_mood || "neutral"}`;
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
  if (!text.trim()) return;
  addMessage("user", text);
  inputEl.value = "";
  inputEl.disabled = true;
  sendBtn.disabled = true;
  faceStage.classList.add("thinking");

  const thinkingEl = addMessage("primo", "Thinking... *whirring softly*");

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
    }
  } catch (err) {
    thinkingEl.remove();
    addMessage("error", `Connection error: ${err.message}`);
  } finally {
    faceStage.classList.remove("thinking");
    inputEl.disabled = false;
    sendBtn.disabled = false;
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
  const res = await fetch("/api/reset", { method: "POST" });
  if (res.ok) {
    const data = await res.json();
    updateState(data.state);
    messagesEl.innerHTML = "";
    addMessage("primo", "Fresh reboot! *happy_chirp* Ready to roll again.");
  }
});

setInterval(() => {
  if (Math.random() < 0.45) {
    faceStage.classList.add("blink");
    setTimeout(() => faceStage.classList.remove("blink"), 150);
  }
}, 3200);

loadState();
inputEl.focus();
