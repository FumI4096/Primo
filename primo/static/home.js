const homeFace = document.getElementById("homeFace");
const homeHeadRig = homeFace.querySelector(".head-rig");
const homeLenses = Array.from(homeFace.querySelectorAll(".lens"));
const hudClock = document.getElementById("hudClock");

// Live HUD clock (HH:MM:SS)
function updateClock() {
  const now = new Date();
  hudClock.textContent = now.toTimeString().slice(0, 8);
}
updateClock();
setInterval(updateClock, 1000);

// Cursor-tracking companion eyes inside the JARVIS core
window.addEventListener("mousemove", (e) => {
  const stageRect = homeFace.getBoundingClientRect();
  const stageCx = stageRect.left + stageRect.width / 2;
  const stageCy = stageRect.top + stageRect.height / 2;

  const normX = Math.max(-1, Math.min(1, (e.clientX - stageCx) / (window.innerWidth * 0.45)));
  const normY = Math.max(-1, Math.min(1, (e.clientY - stageCy) / (window.innerHeight * 0.45)));
  homeHeadRig.style.transform = `translate(${normX * 8}px, ${normY * 5}px) rotate(${normX * 4}deg)`;

  homeLenses.forEach((lens) => {
    const pupil = lens.querySelector(".pupil");
    const rect = lens.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    const angle = Math.atan2(dy, dx);
    const dist = Math.min(8, Math.hypot(dx, dy) / 22);
    pupil.style.transform = `translate(${Math.cos(angle) * dist}px, ${Math.sin(angle) * dist}px)`;
  });
});

document.addEventListener("mouseleave", () => {
  homeHeadRig.style.transform = "translate(0px, 0px) rotate(0deg)";
  homeLenses.forEach((lens) => {
    lens.querySelector(".pupil").style.transform = "translate(0px, 0px)";
  });
});

// Natural occasional blink
setInterval(() => {
  if (Math.random() < 0.45) {
    homeFace.classList.add("blink");
    setTimeout(() => homeFace.classList.remove("blink"), 140);
  }
}, 3200);

// Load live telemetry from Primo's backend
fetch("/api/state")
  .then((r) => (r.ok ? r.json() : null))
  .then((s) => {
    if (!s) return;
    const b = s.body;
    const battery = Math.max(0, Math.min(100, b.battery_pct));
    document.getElementById("hudBattery").textContent = `${battery.toFixed(0)}%`;
    document.getElementById("hudBatteryBar").style.width = `${battery}%`;
    document.getElementById("hudMemories").textContent = String((s.memories || []).length);
    document.getElementById("hudPos").textContent = `(${b.x_cm.toFixed(0)}, ${b.y_cm.toFixed(0)})`;
    document.getElementById("hudHeading").textContent = `${b.heading_deg.toFixed(0)}°`;

    const mood = (b.eye_mood || "neutral").toLowerCase();
    document.getElementById("homeMood").textContent = `STATE // ${mood.toUpperCase()}`;
    homeFace.className = `core-face mood-${mood}`;
  })
  .catch(() => {});
