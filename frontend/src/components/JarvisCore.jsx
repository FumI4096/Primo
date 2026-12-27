import { useEffect, useRef, useState } from "react";

export default function JarvisCore({
  mood,
  isBusy,
  isIdleSleepy,
  ticker,
  ringsRef,
  auraRef,
  large = false,
  compact = false,
}) {
  const faceRef = useRef(null);
  const headRigRef = useRef(null);
  const leftPupilRef = useRef(null);
  const rightPupilRef = useRef(null);
  const leftLensRef = useRef(null);
  const rightLensRef = useRef(null);
  const [blinking, setBlinking] = useState(false);

  useEffect(() => {
    const id = setInterval(() => {
      if (Math.random() < 0.45) {
        setBlinking(true);
        setTimeout(() => setBlinking(false), 140);
      }
    }, 3200);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    function handleMove(e) {
      if (isIdleSleepy || !faceRef.current || !headRigRef.current) return;
      const stageRect = faceRef.current.getBoundingClientRect();
      const stageCx = stageRect.left + stageRect.width / 2;
      const stageCy = stageRect.top + stageRect.height / 2;
      const normX = Math.max(-1, Math.min(1, (e.clientX - stageCx) / (window.innerWidth * 0.45)));
      const normY = Math.max(-1, Math.min(1, (e.clientY - stageCy) / (window.innerHeight * 0.45)));
      const moveScale = compact ? 0.55 : 1;
      headRigRef.current.style.transform = `translate(${normX * 7 * moveScale}px, ${normY * 4 * moveScale}px) rotate(${normX * 3.5}deg)`;

      [
        [leftLensRef.current, leftPupilRef.current],
        [rightLensRef.current, rightPupilRef.current],
      ].forEach(([lens, pupil]) => {
        if (!lens || !pupil) return;
        const rect = lens.getBoundingClientRect();
        const dx = e.clientX - (rect.left + rect.width / 2);
        const dy = e.clientY - (rect.top + rect.height / 2);
        const angle = Math.atan2(dy, dx);
        const maxDist = compact ? 3.5 : 6;
        const dist = Math.min(maxDist, Math.hypot(dx, dy) / 28);
        pupil.style.transform = `translate(${Math.cos(angle) * dist}px, ${Math.sin(angle) * dist}px)`;
      });
    }

    function handleLeave() {
      if (headRigRef.current) headRigRef.current.style.transform = "translate(0px, 0px) rotate(0deg)";
      if (leftPupilRef.current) leftPupilRef.current.style.transform = "translate(0px, 0px)";
      if (rightPupilRef.current) rightPupilRef.current.style.transform = "translate(0px, 0px)";
    }

    window.addEventListener("mousemove", handleMove);
    document.addEventListener("mouseleave", handleLeave);
    return () => {
      window.removeEventListener("mousemove", handleMove);
      document.removeEventListener("mouseleave", handleLeave);
    };
  }, [isIdleSleepy, compact]);

  const effectiveMood = isIdleSleepy ? "sleepy" : mood || "neutral";

  const coreSvg = (
    <div
      className={`relative flex shrink-0 items-center justify-center ${
        large ? "h-[286px] w-[286px]" : compact ? "h-[92px] w-[92px]" : "h-[206px] w-[206px]"
      } ${isBusy ? "core-busy" : ""}`}
    >
      <div
        ref={auraRef}
        className={`pointer-events-none absolute rounded-full bg-[radial-gradient(circle,rgba(244,185,66,0.25),transparent_70%)] transition-transform duration-75 ${
          large ? "h-[200px] w-[200px]" : compact ? "h-[68px] w-[68px]" : "h-[146px] w-[146px]"
        }`}
      />

      <svg
        ref={ringsRef}
        className={`pointer-events-none absolute inset-0 h-full w-full transition-transform duration-75 ${
          isBusy
            ? "drop-shadow-[0_0_12px_rgba(255,217,125,0.68)]"
            : "drop-shadow-[0_0_8px_rgba(244,185,66,0.34)]"
        }`}
        viewBox="0 0 300 300"
        fill="none"
        aria-hidden="true"
      >
        <g className="ring-cw-slow">
          <circle cx="150" cy="150" r="142" stroke="rgba(244,185,66,0.28)" strokeWidth="1.5" strokeDasharray="3 7" />
          <circle cx="150" cy="150" r="134" stroke="rgba(244,185,66,0.46)" strokeWidth="2" strokeDasharray="48 24 12 24" />
        </g>
        <g className="ring-ccw-med">
          <circle cx="150" cy="150" r="118" stroke="rgba(255,217,125,0.8)" strokeWidth="3.5" strokeDasharray="62 42 28 54" strokeLinecap="round" />
          <circle cx="150" cy="150" r="108" stroke="rgba(244,185,66,0.22)" strokeWidth="1" />
        </g>
        <g className="ring-cw-fast">
          <circle cx="150" cy="150" r="95" stroke="rgba(244,185,66,0.52)" strokeWidth="1.5" strokeDasharray="18 14 4 14" />
        </g>
        <line x1="150" y1="2" x2="150" y2="16" stroke="rgba(244,185,66,0.72)" strokeWidth="2" />
        <line x1="150" y1="284" x2="150" y2="298" stroke="rgba(244,185,66,0.72)" strokeWidth="2" />
        <line x1="2" y1="150" x2="16" y2="150" stroke="rgba(244,185,66,0.72)" strokeWidth="2" />
        <line x1="284" y1="150" x2="298" y2="150" stroke="rgba(244,185,66,0.72)" strokeWidth="2" />
      </svg>

      <div
        ref={faceRef}
        className={`relative z-10 flex items-center justify-center mood-${effectiveMood} ${
          blinking ? "is-blinking" : ""
        } ${compact ? "scale-[0.48]" : ""}`}
      >
        <div ref={headRigRef} className="flex items-center gap-2 transition-transform duration-200">
          {[
            { side: "left", cls: "eye-left rounded-[16px_20px_14px_14px]", lensRef: leftLensRef, pupilRef: leftPupilRef },
            { side: "right", cls: "eye-right rounded-[20px_16px_14px_14px]", lensRef: rightLensRef, pupilRef: rightPupilRef },
          ].map(({ side, cls, lensRef, pupilRef }) => (
            <div
              key={side}
              className={`${cls} relative flex h-[44px] w-[58px] items-center justify-center border-2 border-amber-400/70 bg-gradient-to-br from-[#2d323e] to-[#141820] shadow-[0_0_14px_rgba(244,185,66,0.22)]`}
            >
              <div
                ref={lensRef}
                className="relative flex h-8 w-8 items-center justify-center overflow-hidden rounded-full border border-amber-400/30 bg-[radial-gradient(circle_at_35%_35%,#232a38,#090b10_76%)]"
              >
                <div className="eyelid-bar absolute -top-full left-0 z-20 h-full w-full bg-[#12161e] transition-all duration-100" />
                <div
                  ref={pupilRef}
                  className="pupil-dot h-3.5 w-3.5 rounded-full bg-[radial-gradient(circle_at_35%_35%,#fff0b8,#f4b942_65%,#b4690e_100%)] shadow-[0_0_14px_rgba(244,185,66,0.5)] transition-all duration-100"
                />
                <div className="absolute top-1.5 left-2 h-1 w-1 rounded-full bg-white/90" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  // Compact horizontal HUD strip for /chat — doubles vertical chat space!
  if (compact) {
    return (
      <div className="flex shrink-0 items-center justify-between gap-4 border-b border-amber-400/15 bg-[radial-gradient(circle_at_12%_50%,rgba(244,185,66,0.09),transparent_65%)] px-4 py-2">
        <div className="flex min-w-0 items-center gap-3.5">
          {coreSvg}
          <div className="flex min-w-0 flex-col gap-1 font-mono">
            <span className="text-xs font-bold tracking-[0.14em] text-amber-200">
              STATE // {effectiveMood.toUpperCase()}
            </span>
            <span className="max-w-[340px] truncate rounded border border-amber-400/20 bg-amber-400/5 px-2.5 py-0.5 text-[11px] tracking-wider text-slate-400">
              {ticker}
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`flex shrink-0 flex-col items-center ${
        large
          ? "px-2 py-1"
          : "border-b border-amber-400/15 bg-[radial-gradient(circle_at_center,rgba(244,185,66,0.08),transparent_72%)] px-4 pt-3 pb-2.5"
      }`}
    >
      {coreSvg}
      <div className="mt-1.5 flex flex-wrap items-center justify-center gap-3 font-mono text-[11px] tracking-[0.12em]">
        <span className="font-bold text-amber-200">STATE // {effectiveMood.toUpperCase()}</span>
        <span className="max-w-[360px] truncate rounded border border-amber-400/20 bg-amber-400/5 px-2.5 py-0.5 text-slate-400">
          {ticker}
        </span>
      </div>
    </div>
  );
}
