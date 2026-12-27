import { useCallback, useEffect, useRef, useState } from "react";
import TopBar from "./components/TopBar.jsx";
import HomeView from "./components/HomeView.jsx";
import ConfigView from "./components/ConfigView.jsx";
import LeftWing from "./components/LeftWing.jsx";
import JarvisCore from "./components/JarvisCore.jsx";
import ChatPanel from "./components/ChatPanel.jsx";
import RightWing from "./components/RightWing.jsx";

function normalizePath(pathname) {
  if (pathname === "/chat" || pathname === "/config") return pathname;
  return "/";
}

const VALID_VOICES = new Set(["ava", "emma", "andrew", "aria", "sonia"]);

const VOICE_PREVIEWS = {
  ava: "Hi! I am Primo, ready to assist you.",
  emma: "Hey there, I am Primo. Ready whenever you are.",
  andrew: "Good day. Primo online and ready to assist.",
  aria: "Hello! I am Primo, your companion AI agent.",
  sonia: "Hello there. Primo online and at your service.",
};

const INITIAL_BODY = {
  x_cm: 0,
  y_cm: 0,
  heading_deg: 0,
  head_pan: 0,
  head_tilt: 0,
  eye_mood: "neutral",
  battery_pct: 100,
};

const WELCOME_MESSAGE = {
  id: "welcome",
  role: "primo",
  text: "Primo online. You can speak or type in English or Filipino, and I will always answer in English. Try timers, checklists, camera vision, or say Hey Primo in Wake mode.",
  actions: [],
};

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

function splitIntoSentences(text) {
  // Short replies play fastest as a single smooth clip with zero gaps
  if (text.length <= 220) return [text];
  const parts = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const grouped = [];
  for (const part of parts) {
    if (grouped.length > 0 && grouped[grouped.length - 1].length < 40) {
      grouped[grouped.length - 1] += " " + part;
    } else {
      grouped.push(part);
    }
  }
  return grouped.length ? grouped : [text];
}

export default function App() {
  const [route, setRoute] = useState(() => normalizePath(window.location.pathname));
  const [body, setBody] = useState(INITIAL_BODY);
  const [pulse, setPulse] = useState(null);
  const [roomLimit, setRoomLimit] = useState(200);
  const [memories, setMemories] = useState([]);
  const [messages, setMessages] = useState([WELCOME_MESSAGE]);

  const [isBusy, setIsBusy] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isIdleSleepy, setIsIdleSleepy] = useState(false);
  const [ticker, setTicker] = useState("AWAITING INPUT");
  const [audioStatus, setAudioStatus] = useState("IDLE");
  const [showcase, setShowcase] = useState(null);
  const [showcaseFlashKey, setShowcaseFlashKey] = useState(0);

  const [cameraOn, setCameraOn] = useState(false);
  const [wakeWordOn, setWakeWordOn] = useState(false);
  const [handsFree, setHandsFree] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(
    () => localStorage.getItem("primo_voice") !== "off"
  );
  const [selectedVoice, setSelectedVoice] = useState(() => {
    const saved = localStorage.getItem("primo_voice_name") || "ava";
    return VALID_VOICES.has(saved) ? saved : "ava";
  });

  // Refs for DOM, audio analysis, camera, recording, wake-word, and barge-in
  const videoRef = useRef(null);
  const inputRef = useRef(null);
  const ringsRef = useRef(null);
  const auraRef = useRef(null);
  const barRefs = useRef([]);

  const cameraStreamRef = useRef(null);
  const audioCtxRef = useRef(null);
  const analyserRef = useRef(null);
  const freqDataRef = useRef(null);
  const audioReactiveRef = useRef(false);
  const audioFrameRef = useRef(null);
  const currentAudioRef = useRef(null);
  const currentAudioUrlRef = useRef(null);
  const ttsAbortRef = useRef(null);
  const ttsSessionRef = useRef(0);

  const mediaRecorderRef = useRef(null);
  const micStreamRef = useRef(null);
  const chunksRef = useRef([]);
  const silenceTimerRef = useRef(null);
  const bargeTimerRef = useRef(null);
  const bargeStreamRef = useRef(null);
  const wakeActiveRef = useRef(false);
  const lastActivityRef = useRef(Date.now());

  // Synced state refs for async callbacks
  const voiceEnabledRef = useRef(voiceEnabled);
  const selectedVoiceRef = useRef(selectedVoice);
  const handsFreeRef = useRef(handsFree);
  const wakeWordOnRef = useRef(wakeWordOn);
  const isBusyRef = useRef(isBusy);
  const isListeningRef = useRef(isListening);
  const moodRef = useRef(body.eye_mood);

  useEffect(() => { voiceEnabledRef.current = voiceEnabled; }, [voiceEnabled]);
  useEffect(() => { selectedVoiceRef.current = selectedVoice; }, [selectedVoice]);
  useEffect(() => { handsFreeRef.current = handsFree; }, [handsFree]);
  useEffect(() => { wakeWordOnRef.current = wakeWordOn; }, [wakeWordOn]);
  useEffect(() => { isBusyRef.current = isBusy; }, [isBusy]);
  useEffect(() => { isListeningRef.current = isListening; }, [isListening]);
  useEffect(() => { moodRef.current = body.eye_mood; }, [body.eye_mood]);

  const canRecord =
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);

  const navigate = useCallback((nextPath) => {
    const clean = normalizePath(nextPath);
    if (window.location.pathname !== clean) {
      window.history.pushState({}, "", clean);
    }
    setRoute(clean);
  }, []);

  useEffect(() => {
    const onPop = () => setRoute(normalizePath(window.location.pathname));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Re-attach live camera stream if user switches pages while camera is active
  useEffect(() => {
    if (route === "/chat" && cameraStreamRef.current && videoRef.current) {
      videoRef.current.srcObject = cameraStreamRef.current;
    }
  }, [route]);

  const touchActivity = useCallback(() => {
    lastActivityRef.current = Date.now();
    setIsIdleSleepy(false);
  }, []);

  const ensureAudioContext = useCallback(() => {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtxRef.current) audioCtxRef.current = new Ctx();
    if (audioCtxRef.current.state === "suspended") audioCtxRef.current.resume();
    return audioCtxRef.current;
  }, []);

  const resetAudioVisuals = useCallback(() => {
    audioReactiveRef.current = false;
    if (audioFrameRef.current) {
      cancelAnimationFrame(audioFrameRef.current);
      audioFrameRef.current = null;
    }
    if (ringsRef.current) ringsRef.current.style.transform = "scale(1)";
    if (auraRef.current) {
      auraRef.current.style.transform = "scale(1)";
      auraRef.current.style.opacity = "0.65";
    }
    setAudioStatus(isBusyRef.current ? "COMPUTING" : "IDLE");
    barRefs.current.forEach((bar) => {
      if (bar) {
        bar.style.height = "18%";
        bar.style.opacity = "0.5";
      }
    });
  }, []);

  const startAudioReactiveLoop = useCallback(() => {
    audioReactiveRef.current = true;
    setAudioStatus("VOICE ACTIVE");

    function frame() {
      const analyser = analyserRef.current;
      const freqData = freqDataRef.current;
      if (!audioReactiveRef.current || !analyser || !freqData) {
        resetAudioVisuals();
        return;
      }
      analyser.getByteFrequencyData(freqData);
      const bins = Math.min(32, freqData.length);
      let sum = 0;
      for (let i = 0; i < bins; i++) sum += freqData[i];
      const energy = sum / (bins * 255);

      if (ringsRef.current) {
        ringsRef.current.style.transform = `scale(${(1 + energy * 0.14).toFixed(3)})`;
      }
      if (auraRef.current) {
        auraRef.current.style.transform = `scale(${(0.95 + energy * 0.55).toFixed(3)})`;
        auraRef.current.style.opacity = String(Math.min(1, 0.45 + energy * 0.9));
      }

      const bars = barRefs.current;
      const step = Math.max(1, Math.floor(bins / Math.max(1, bars.length)));
      bars.forEach((bar, idx) => {
        if (!bar) return;
        const val = freqData[idx * step] / 255;
        bar.style.height = `${Math.max(12, Math.round(14 + val * 86))}%`;
        bar.style.opacity = String(Math.max(0.45, Math.min(1, 0.35 + val)));
      });

      audioFrameRef.current = requestAnimationFrame(frame);
    }
    audioFrameRef.current = requestAnimationFrame(frame);
  }, [resetAudioVisuals]);

  const stopBargeInMonitor = useCallback(() => {
    if (bargeTimerRef.current) {
      clearInterval(bargeTimerRef.current);
      bargeTimerRef.current = null;
    }
    if (bargeStreamRef.current) {
      bargeStreamRef.current.getTracks().forEach((t) => t.stop());
      bargeStreamRef.current = null;
    }
  }, []);

  const stopSpeaking = useCallback(() => {
    ttsSessionRef.current += 1;
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    stopBargeInMonitor();
    resetAudioVisuals();
    if (currentAudioRef.current) {
      currentAudioRef.current.onplay = null;
      currentAudioRef.current.onended = null;
      currentAudioRef.current.onerror = null;
      currentAudioRef.current.pause();
      currentAudioRef.current.src = "";
      currentAudioRef.current = null;
    }
    if (currentAudioUrlRef.current) {
      URL.revokeObjectURL(currentAudioUrlRef.current);
      currentAudioUrlRef.current = null;
    }
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  }, [resetAudioVisuals, stopBargeInMonitor]);

  const playChirp = useCallback(
    (soundName) => {
      if (!voiceEnabledRef.current) return;
      const ctx = ensureAudioContext();
      if (!ctx) return;
      const patterns = {
        happy_chirp: [[587, 0.08], [880, 0.11]],
        curious_beep: [[440, 0.09], [554, 0.12]],
        sad_whir: [[420, 0.12], [310, 0.16]],
        excited_trill: [[659, 0.07], [880, 0.07], [1174, 0.1]],
        sleepy_hum: [[293, 0.18], [246, 0.22]],
        alert_boop: [[740, 0.08], [740, 0.08]],
        wake_chime: [[523, 0.07], [784, 0.09], [1046, 0.11]],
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
    },
    [ensureAudioContext]
  );

  // Forward refs for post-speech continuation (Hands-Free or Wake Word)
  const startListeningRef = useRef(null);
  const startWakeLoopRef = useRef(null);

  const resumePassiveMode = useCallback((delayMs = 450) => {
    setTimeout(() => {
      if (isBusyRef.current || isListeningRef.current) return;
      if (handsFreeRef.current) {
        startListeningRef.current?.();
      } else if (wakeWordOnRef.current) {
        startWakeLoopRef.current?.();
      }
    }, delayMs);
  }, []);

  // Optional barge-in interruption while Primo is speaking in Hands-Free mode
  const startBargeInMonitor = useCallback(async () => {
    if (!handsFreeRef.current || !canRecord || bargeStreamRef.current) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      if (!currentAudioRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      bargeStreamRef.current = stream;
      const ctx = ensureAudioContext();
      if (!ctx) return;
      const src = ctx.createMediaStreamSource(stream);
      const micAnalyser = ctx.createAnalyser();
      micAnalyser.fftSize = 256;
      src.connect(micAnalyser);
      const buf = new Uint8Array(micAnalyser.frequencyBinCount);
      let loudHits = 0;

      bargeTimerRef.current = setInterval(() => {
        if (!currentAudioRef.current) {
          stopBargeInMonitor();
          return;
        }
        micAnalyser.getByteTimeDomainData(buf);
        let peak = 0;
        for (let i = 0; i < buf.length; i++) peak = Math.max(peak, Math.abs(buf[i] - 128));
        // Higher threshold so laptop speakers don't false-trigger barge-in
        if (peak > 42) {
          loudHits += 1;
          if (loudHits >= 4) {
            stopSpeaking();
            setTicker("INTERRUPTED // LISTENING");
            startListeningRef.current?.();
          }
        } else {
          loudHits = 0;
        }
      }, 120);
    } catch (_err) {
      // Ignore if mic busy
    }
  }, [canRecord, ensureAudioContext, stopBargeInMonitor, stopSpeaking]);

  // Clean, single-voice pipelined TTS (zero overlapping voices, fast first-sentence playback)
  const speakReply = useCallback(
    async (text, mood = moodRef.current) => {
      if (!voiceEnabledRef.current) {
        resumePassiveMode();
        return;
      }
      const spoken = cleanTextForSpeech(text);
      if (!spoken) {
        resumePassiveMode();
        return;
      }

      stopSpeaking();
      const sessionId = ++ttsSessionRef.current;
      const controller = new AbortController();
      ttsAbortRef.current = controller;
      const sentences = splitIntoSentences(spoken);

      const fetchSentenceBlob = (sentence) =>
        fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            text: sentence,
            voice: selectedVoiceRef.current,
            mood: mood || "neutral",
          }),
        }).then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.blob();
        });

      let playedAny = false;
      try {
        // Fetch sentence 1 solo first (fastest), then prefetch 1 sentence ahead while playing
        let nextPromise = fetchSentenceBlob(sentences[0]);

        for (let i = 0; i < sentences.length; i++) {
          const blob = await nextPromise;
          if (!voiceEnabledRef.current || sessionId !== ttsSessionRef.current) return;

          // Start prefetching sentence i+1 right as sentence i begins playing
          if (i + 1 < sentences.length) {
            nextPromise = fetchSentenceBlob(sentences[i + 1]);
          }

          if (i === 0) startBargeInMonitor();

          await new Promise((resolve) => {
            if ("speechSynthesis" in window) window.speechSynthesis.cancel();
            const url = URL.createObjectURL(blob);
            currentAudioUrlRef.current = url;
            const audio = new Audio(url);
            currentAudioRef.current = audio;

            const ctx = ensureAudioContext();
            if (ctx) {
              try {
                const source = ctx.createMediaElementSource(audio);
                const analyser = ctx.createAnalyser();
                analyser.fftSize = 128;
                analyser.smoothingTimeConstant = 0.72;
                analyserRef.current = analyser;
                freqDataRef.current = new Uint8Array(analyser.frequencyBinCount);
                source.connect(analyser);
                analyser.connect(ctx.destination);
              } catch (_audioErr) {
                analyserRef.current = null;
              }
            }

            let settled = false;
            const finish = () => {
              if (settled) return;
              settled = true;
              if (currentAudioUrlRef.current === url) {
                URL.revokeObjectURL(url);
                currentAudioUrlRef.current = null;
              }
              if (currentAudioRef.current === audio) currentAudioRef.current = null;
              resolve();
            };

            audio.onplay = () => {
              playedAny = true;
              setTicker("SPEAKING");
              if (analyserRef.current) startAudioReactiveLoop();
            };
            audio.onended = finish;
            audio.onerror = finish;
            audio.play().catch(finish);
          });

          if (sessionId !== ttsSessionRef.current) return;
        }
        stopBargeInMonitor();
        resetAudioVisuals();
        setTicker(wakeWordOnRef.current ? 'STANDBY // SAY "HEY PRIMO"' : "AWAITING INPUT");
        resumePassiveMode();
      } catch (err) {
        if (err?.name === "AbortError" || sessionId !== ttsSessionRef.current) return;
        stopBargeInMonitor();
        resetAudioVisuals();
        // Only fall back to browser voice if neural TTS failed before playing anything
        if (!playedAny && "speechSynthesis" in window && sessionId === ttsSessionRef.current) {
          window.speechSynthesis.cancel();
          const utter = new SpeechSynthesisUtterance(spoken);
          utter.onend = () => {
            setTicker("AWAITING INPUT");
            resumePassiveMode();
          };
          window.speechSynthesis.speak(utter);
        } else {
          resumePassiveMode();
        }
      }
    },
    [
      ensureAudioContext,
      resetAudioVisuals,
      resumePassiveMode,
      startAudioReactiveLoop,
      startBargeInMonitor,
      stopBargeInMonitor,
      stopSpeaking,
    ]
  );

  const applyBackendState = useCallback((state, hydrateMessages = false) => {
    if (!state) return;
    if (state.room_limit_cm) setRoomLimit(state.room_limit_cm);
    if (state.body) setBody(state.body);
    if (Array.isArray(state.memories)) setMemories(state.memories);
    if (hydrateMessages && Array.isArray(state.messages) && state.messages.length > 0) {
      setMessages(state.messages);
    }
    setIsIdleSleepy(false);
  }, []);

  const captureCameraFrame = useCallback(() => {
    const video = videoRef.current;
    if (!cameraStreamRef.current || !video || video.readyState < 2) return null;
    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 480;
    const scale = Math.min(1, 640 / vw);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(vw * scale);
    canvas.height = Math.round(vh * scale);
    canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.75);
  }, []);

  const stopMicStream = useCallback(() => {
    if (silenceTimerRef.current) {
      clearInterval(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    wakeActiveRef.current = false;
    setIsListening(false);
  }, []);

  const stopListening = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
      mediaRecorderRef.current.stop();
    } else {
      stopMicStream();
    }
  }, [stopMicStream]);

  // Core SSE streaming chat handler (with live voice transcription!)
  const sendMessage = useCallback(
    async (text, audioData = null) => {
      const cleanText = (text || "").trim();
      if ((!cleanText && !audioData) || isBusyRef.current) return;

      touchActivity();
      if (isListeningRef.current || wakeActiveRef.current) stopMicStream();
      stopSpeaking();

      const imageData = captureCameraFrame();
      const userMsgId = `user-${Date.now()}`;
      const thinkingId = `thinking-${Date.now()}`;

      setIsBusy(true);
      setAudioStatus("COMPUTING");
      setTicker(audioData ? "TRANSCRIBING VOICE" : "PROCESSING REQUEST");
      setMessages((prev) => [
        ...prev,
        { id: userMsgId, role: "user", text: cleanText || "Transcribing voice...", actions: [] },
        { id: thinkingId, role: "primo", text: "Processing...", actions: [] },
      ]);

      try {
        const res = await fetch("/api/chat/stream", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: cleanText,
            image_data: imageData,
            audio_data: audioData,
          }),
        });
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);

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

            if (evt.type === "transcript" && evt.text) {
              setMessages((prev) =>
                prev.map((m) => (m.id === userMsgId ? { ...m, text: evt.text } : m))
              );
            } else if (evt.type === "phase" || evt.type === "tool_start") {
              const label = evt.label || "WORKING";
              setTicker(label);
              setMessages((prev) =>
                prev.map((m) => (m.id === thinkingId ? { ...m, text: `${label}...` } : m))
              );
            } else if (evt.type === "showcase") {
              setShowcase(evt.showcase);
              setShowcaseFlashKey((k) => k + 1);
            } else if (evt.type === "done") {
              applyBackendState(evt.state);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === thinkingId
                    ? { id: `primo-${Date.now()}`, role: "primo", text: evt.reply, actions: evt.actions || [] }
                    : m
                )
              );
              for (const act of evt.actions || []) {
                const match = act.match(/Played sound:\s*\*([a-z_]+)\*/i);
                if (match) {
                  playChirp(match[1].toLowerCase());
                  break;
                }
              }
              speakReply(evt.reply, evt.state?.body?.eye_mood);
            } else if (evt.type === "error") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === thinkingId
                    ? { id: `err-${Date.now()}`, role: "error", text: `Error: ${evt.detail || "Request failed."}`, actions: [] }
                    : m
                )
              );
              setTicker("ERROR // RECOVERED");
            }
          }
        }
      } catch (err) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === thinkingId
              ? { id: `err-${Date.now()}`, role: "error", text: `Connection error: ${err.message}`, actions: [] }
              : m
          )
        );
        setTicker("OFFLINE");
      } finally {
        setIsBusy(false);
        if (!audioReactiveRef.current) setAudioStatus("IDLE");
        inputRef.current?.focus();
      }
    },
    [applyBackendState, captureCameraFrame, playChirp, speakReply, stopMicStream, stopSpeaking, touchActivity]
  );

  // Active Microphone Recording -> /api/chat/stream (with optional auto-stop on silence)
  const startListening = useCallback(
    async (autoStopOnSilence = false) => {
      if (!canRecord || isBusyRef.current || isListeningRef.current) return;
      if (wakeActiveRef.current) stopMicStream();
      touchActivity();
      stopSpeaking();

      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (err) {
        setHandsFree(false);
        setWakeWordOn(false);
        setMessages((prev) => [
          ...prev,
          { id: `mic-err-${Date.now()}`, role: "error", text: `Microphone permission error: ${err.message}`, actions: [] },
        ]);
        return;
      }

      micStreamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : "";

      chunksRef.current = [];
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      setIsListening(true);
      setTicker("RECORDING VOICE");

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        stopMicStream();
        if (blob.size < 1200) {
          if (!isBusyRef.current) setTicker("AWAITING INPUT");
          resumePassiveMode(600);
          return;
        }
        const reader = new FileReader();
        reader.onloadend = () => sendMessage("", reader.result);
        reader.readAsDataURL(blob);
      };

      recorder.start();

      if (handsFreeRef.current || autoStopOnSilence) {
        const ctx = ensureAudioContext();
        if (ctx) {
          const micSource = ctx.createMediaStreamSource(stream);
          const micAnalyser = ctx.createAnalyser();
          micAnalyser.fftSize = 256;
          micSource.connect(micAnalyser);
          const data = new Uint8Array(micAnalyser.frequencyBinCount);
          let heardSpeech = false;
          let silenceMs = 0;

          silenceTimerRef.current = setInterval(() => {
            if (!mediaRecorderRef.current || mediaRecorderRef.current.state !== "recording") {
              clearInterval(silenceTimerRef.current);
              silenceTimerRef.current = null;
              return;
            }
            micAnalyser.getByteTimeDomainData(data);
            let peak = 0;
            for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i] - 128));
            if (peak > 12) {
              heardSpeech = true;
              silenceMs = 0;
            } else if (heardSpeech) {
              silenceMs += 150;
              if (silenceMs >= 1300) stopListening();
            }
          }, 150);
        }
      }
    },
    [canRecord, ensureAudioContext, resumePassiveMode, sendMessage, stopListening, stopMicStream, stopSpeaking, touchActivity]
  );

  // Passive "Hey Primo" Wake Word Loop (VAD -> /api/wake)
  const startWakeLoop = useCallback(async () => {
    if (!wakeWordOnRef.current || !canRecord || isBusyRef.current || isListeningRef.current || wakeActiveRef.current) {
      return;
    }

    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      setWakeWordOn(false);
      setMessages((prev) => [
        ...prev,
        { id: `wake-err-${Date.now()}`, role: "error", text: `Wake mic error: ${err.message}`, actions: [] },
      ]);
      return;
    }

    if (!wakeWordOnRef.current) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }

    wakeActiveRef.current = true;
    micStreamRef.current = stream;
    setTicker('STANDBY // SAY "HEY PRIMO"');

    const ctx = ensureAudioContext();
    if (!ctx) return;
    const src = ctx.createMediaStreamSource(stream);
    const vadAnalyser = ctx.createAnalyser();
    vadAnalyser.fftSize = 256;
    src.connect(vadAnalyser);
    const buf = new Uint8Array(vadAnalyser.frequencyBinCount);

    const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
      ? "audio/webm;codecs=opus"
      : MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "";

    let burstRecorder = null;
    let burstChunks = [];
    let silenceMs = 0;
    let recordingMs = 0;

    silenceTimerRef.current = setInterval(() => {
      if (!wakeWordOnRef.current || !wakeActiveRef.current || isBusyRef.current || currentAudioRef.current) {
        return;
      }
      vadAnalyser.getByteTimeDomainData(buf);
      let peak = 0;
      for (let i = 0; i < buf.length; i++) peak = Math.max(peak, Math.abs(buf[i] - 128));

      if (!burstRecorder && peak > 14) {
        burstChunks = [];
        silenceMs = 0;
        recordingMs = 0;
        burstRecorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
        burstRecorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) burstChunks.push(e.data);
        };
        burstRecorder.onstop = () => {
          const blob = new Blob(burstChunks, { type: burstRecorder.mimeType || "audio/webm" });
          burstRecorder = null;
          if (blob.size < 1500 || !wakeWordOnRef.current || isBusyRef.current) return;

          const reader = new FileReader();
          reader.onloadend = async () => {
            try {
              const res = await fetch("/api/wake", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ audio_data: reader.result }),
              });
              if (!res.ok) return;
              const data = await res.json();
              if (!data.triggered || !wakeWordOnRef.current) return;

              stopMicStream();
              playChirp("wake_chime");
              touchActivity();
              if (data.command && data.command.length >= 2) {
                sendMessage(data.command);
              } else {
                setTicker("WAKE DETECTED // LISTENING");
                startListening(true);
              }
            } catch (_err) {
              // Stay quiet on transient wake check errors
            }
          };
          reader.readAsDataURL(blob);
        };
        burstRecorder.start();
      } else if (burstRecorder && burstRecorder.state === "recording") {
        recordingMs += 150;
        if (peak > 12) silenceMs = 0;
        else silenceMs += 150;
        if (silenceMs >= 900 || recordingMs >= 5500) {
          burstRecorder.stop();
        }
      }
    }, 150);
  }, [canRecord, ensureAudioContext, playChirp, sendMessage, startListening, stopMicStream, touchActivity]);

  useEffect(() => { startListeningRef.current = startListening; }, [startListening]);
  useEffect(() => { startWakeLoopRef.current = startWakeLoop; }, [startWakeLoop]);

  // Camera toggle
  const toggleCamera = useCallback(async () => {
    touchActivity();
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((t) => t.stop());
      cameraStreamRef.current = null;
      if (videoRef.current) videoRef.current.srcObject = null;
      setCameraOn(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      cameraStreamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
      setCameraOn(true);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { id: `cam-err-${Date.now()}`, role: "error", text: `Camera error: ${err.message}`, actions: [] },
      ]);
    }
  }, [touchActivity]);

  // Manual move, recharge, memory editor & reset
  const handleManualMove = useCallback(
    async (direction) => {
      touchActivity();
      setTicker(`MANUAL DRIVE // ${direction.toUpperCase()}`);
      try {
        const res = await fetch("/api/body/move", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ direction, duration_sec: 0.6, speed: 65 }),
        });
        if (res.ok) applyBackendState((await res.json()).state);
      } catch (err) {
        console.error("Move failed:", err);
      }
    },
    [applyBackendState, touchActivity]
  );

  const handleRecharge = useCallback(async () => {
    touchActivity();
    const res = await fetch("/api/body/recharge", { method: "POST" });
    if (res.ok) {
      applyBackendState((await res.json()).state);
      playChirp("happy_chirp");
      setTicker("POWER CELL RECHARGED");
    }
  }, [applyBackendState, playChirp, touchActivity]);

  const handleAddMemory = useCallback(
    async (fact) => {
      touchActivity();
      const res = await fetch("/api/memories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fact }),
      });
      if (res.ok) applyBackendState((await res.json()).state);
    },
    [applyBackendState, touchActivity]
  );

  const handleDeleteMemory = useCallback(
    async (index) => {
      touchActivity();
      const res = await fetch(`/api/memories/${index}`, { method: "DELETE" });
      if (res.ok) applyBackendState((await res.json()).state);
    },
    [applyBackendState, touchActivity]
  );

  const handleReset = useCallback(async () => {
    touchActivity();
    stopSpeaking();
    setShowcase(null);
    const res = await fetch("/api/reset", { method: "POST" });
    if (res.ok) {
      applyBackendState((await res.json()).state);
      setMessages([WELCOME_MESSAGE]);
      setTicker("SYSTEMS NOMINAL");
    }
  }, [applyBackendState, stopSpeaking, touchActivity]);

  const runProactiveCheck = useCallback(
    async (force = false) => {
      if (isBusyRef.current || isListeningRef.current) return;
      if (force) {
        setIsBusy(true);
        setTicker("DESK BUDDY // CHECKING IN");
      }
      try {
        const res = await fetch("/api/proactive/check", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            force,
            idle_minutes: (Date.now() - lastActivityRef.current) / 60000,
          }),
        });
        if (!res.ok) return;
        const data = await res.json();
        if (data.pulse) setPulse(data.pulse);
        if (!data.triggered) return;

        applyBackendState(data.state);
        if (data.showcase) {
          setShowcase(data.showcase);
          setShowcaseFlashKey((k) => k + 1);
        }
        setMessages((prev) => [
          ...prev,
          {
            id: `proactive-${Date.now()}`,
            role: "primo",
            text: data.reply,
            actions: data.actions || ["Proactive Desk Buddy check-in"],
          },
        ]);
        playChirp("curious_beep");
        speakReply(data.reply, data.state?.body?.eye_mood);
      } catch (_err) {
        // Silent fail on background heartbeat
      } finally {
        if (force) setIsBusy(false);
      }
    },
    [applyBackendState, playChirp, speakReply]
  );

  // Poll live host PC System Pulse every 5s
  useEffect(() => {
    const fetchPulse = () => {
      fetch("/api/system/pulse")
        .then((r) => (r.ok ? r.json() : null))
        .then((p) => {
          if (p && p.ok) setPulse(p);
        })
        .catch(() => {});
    };
    fetchPulse();
    const id = setInterval(fetchPulse, 5000);
    return () => clearInterval(id);
  }, []);

  // Proactive Desk Buddy heartbeat every 60s
  useEffect(() => {
    const id = setInterval(() => {
      runProactiveCheck(false);
    }, 60000);
    return () => clearInterval(id);
  }, [runProactiveCheck]);

  // Load initial backend state + persistent chat history
  useEffect(() => {
    fetch("/api/state")
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => applyBackendState(s, true))
      .catch(() => {});
  }, [applyBackendState]);

  // Keyboard shortcuts: Arrow driving + Escape to interrupt Primo speaking
  useEffect(() => {
    const keyMap = {
      ArrowUp: "forward",
      ArrowDown: "backward",
      ArrowLeft: "spin_left",
      ArrowRight: "spin_right",
    };
    function onKeyDown(e) {
      if (e.key === "Escape" && currentAudioRef.current) {
        stopSpeaking();
        setTicker("INTERRUPTED");
        return;
      }
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const dir = keyMap[e.key];
      if (dir) {
        e.preventDefault();
        handleManualMove(dir);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleManualMove, stopSpeaking]);

  // Ambient wave for neural bars when idle/computing
  useEffect(() => {
    const id = setInterval(() => {
      if (audioReactiveRef.current) return;
      const busy = isBusyRef.current;
      barRefs.current.forEach((bar, i) => {
        if (!bar) return;
        const base = busy ? 36 : 14;
        const amp = busy ? 54 : 20;
        const wave = Math.abs(Math.sin(Date.now() / (busy ? 180 : 650) + i * 0.55));
        bar.style.height = `${Math.round(base + wave * amp)}%`;
        bar.style.opacity = busy ? "0.9" : "0.45";
      });
    }, 140);
    return () => clearInterval(id);
  }, []);

  // Idle sleepy timer (60s)
  useEffect(() => {
    const id = setInterval(() => {
      if (isBusyRef.current || isListeningRef.current || currentAudioRef.current) return;
      if ((Date.now() - lastActivityRef.current) / 1000 >= 60) {
        setIsIdleSleepy(true);
        setTicker("LOW POWER STANDBY");
      }
    }, 6000);
    return () => clearInterval(id);
  }, []);

  const handleToggleWakeWord = useCallback(() => {
    touchActivity();
    if (!canRecord) return;
    const next = !wakeWordOnRef.current;
    setWakeWordOn(next);
    wakeWordOnRef.current = next;
    if (next) {
      setHandsFree(false);
      handsFreeRef.current = false;
      stopSpeaking();
      startWakeLoop();
    } else {
      stopMicStream();
      setTicker("AWAITING INPUT");
    }
  }, [canRecord, startWakeLoop, stopMicStream, stopSpeaking, touchActivity]);

  const handleToggleHandsFree = useCallback(() => {
    touchActivity();
    if (!canRecord) return;
    const next = !handsFreeRef.current;
    setHandsFree(next);
    handsFreeRef.current = next;
    if (next) {
      setWakeWordOn(false);
      wakeWordOnRef.current = false;
      if (!voiceEnabledRef.current) {
        setVoiceEnabled(true);
        localStorage.setItem("primo_voice", "on");
      }
      stopSpeaking();
      startListening(true);
    } else if (isListeningRef.current) {
      stopListening();
    }
  }, [canRecord, startListening, stopListening, stopSpeaking, touchActivity]);

  const handleChangeVoice = useCallback(
    (val) => {
      touchActivity();
      setSelectedVoice(val);
      selectedVoiceRef.current = val;
      localStorage.setItem("primo_voice_name", val);
      if (voiceEnabledRef.current) {
        speakReply(VOICE_PREVIEWS[val] || "Hi! This is my new voice.", "neutral");
      }
    },
    [speakReply, touchActivity]
  );

  const handleToggleVoice = useCallback(() => {
    touchActivity();
    const next = !voiceEnabledRef.current;
    setVoiceEnabled(next);
    localStorage.setItem("primo_voice", next ? "on" : "off");
    if (!next) stopSpeaking();
  }, [stopSpeaking, touchActivity]);

  return (
    <div className="jarvis-bg relative flex h-dvh flex-col overflow-hidden max-lg:h-auto max-lg:min-h-dvh max-lg:overflow-y-auto">
      <TopBar
        route={route}
        onNavigate={navigate}
        cameraOn={cameraOn}
        onToggleCamera={toggleCamera}
        wakeWordOn={wakeWordOn}
        onToggleWakeWord={handleToggleWakeWord}
        handsFree={handsFree}
        onToggleHandsFree={handleToggleHandsFree}
        canRecord={canRecord}
        selectedVoice={selectedVoice}
        onChangeVoice={handleChangeVoice}
        voiceEnabled={voiceEnabled}
        onToggleVoice={handleToggleVoice}
        onReset={handleReset}
      />

      {route === "/" && (
        <HomeView
          body={body}
          pulse={pulse}
          memoriesCount={memories.length}
          isBusy={isBusy}
          isIdleSleepy={isIdleSleepy}
          ticker={ticker}
          ringsRef={ringsRef}
          auraRef={auraRef}
          onNavigate={navigate}
          onRecharge={handleRecharge}
          onTriggerCheckin={() => runProactiveCheck(true)}
        />
      )}

      {route === "/chat" && (
        <main className="grid min-h-0 flex-1 grid-cols-[270px_1fr_340px] gap-3.5 p-3.5 px-4.5 max-lg:grid-cols-1">
          <LeftWing
            body={body}
            pulse={pulse}
            roomLimit={roomLimit}
            memories={memories}
            cameraOn={cameraOn}
            videoRef={videoRef}
            onMove={handleManualMove}
            onRecharge={handleRecharge}
            onAddMemory={handleAddMemory}
            onDeleteMemory={handleDeleteMemory}
          />

          <section className="flex min-h-0 flex-col overflow-hidden rounded-lg border border-amber-400/20 bg-[#0d1016]/65 max-lg:order-first max-lg:min-h-[75dvh]">
            <JarvisCore
              mood={body.eye_mood}
              isBusy={isBusy}
              isIdleSleepy={isIdleSleepy}
              ticker={ticker}
              ringsRef={ringsRef}
              auraRef={auraRef}
            />
            <ChatPanel
              messages={messages}
              isBusy={isBusy}
              isListening={isListening}
              handsFree={handsFree}
              canRecord={canRecord}
              inputRef={inputRef}
              onSend={(t) => sendMessage(t)}
              onToggleMic={() => {
                touchActivity();
                if (!canRecord || isBusy) return;
                if (currentAudioRef.current) stopSpeaking();
                if (isListening) stopListening();
                else startListening(false);
              }}
            />
          </section>

          <RightWing
            showcase={showcase}
            showcaseFlashKey={showcaseFlashKey}
            onClearShowcase={() => {
              touchActivity();
              setShowcase(null);
            }}
            onTimerComplete={() => {
              playChirp("wake_chime");
              setTicker("TIMER COMPLETE");
            }}
            audioStatus={audioStatus}
            barRefs={barRefs}
          />
        </main>
      )}

      {route === "/config" && (
        <ConfigView
          selectedVoice={selectedVoice}
          onChangeVoice={handleChangeVoice}
          voiceEnabled={voiceEnabled}
          onToggleVoice={handleToggleVoice}
          wakeWordOn={wakeWordOn}
          onToggleWakeWord={handleToggleWakeWord}
          handsFree={handsFree}
          onToggleHandsFree={handleToggleHandsFree}
          cameraOn={cameraOn}
          onToggleCamera={toggleCamera}
          canRecord={canRecord}
          isBusy={isBusy}
          onTriggerCheckin={() => {
            navigate("/chat");
            runProactiveCheck(true);
          }}
          onRecharge={handleRecharge}
          onReset={handleReset}
        />
      )}
    </div>
  );
}
