import { useEffect, useRef, useState } from "react";
import type { InterviewerPersona } from "../types";
import { INTERVIEW_TYPE_LABEL } from "../types";

const SEGMENTS = 26;

function tone(patience: number) {
  if (patience > 55) return { on: "bg-signal", glow: "shadow-[0_0_6px_-1px_var(--color-signal)]" };
  if (patience > 25) return { on: "bg-warn", glow: "" };
  return { on: "bg-danger", glow: "shadow-[0_0_7px_-1px_var(--color-danger)]" };
}

/**
 * 全场的主记忆点：面试官耐心值以 LED 段抽落，
 * 每次 submitAnswer 返回 patienceDelta 时浮出增量。
 */
export function PatienceGauge({ person }: { person: InterviewerPersona }) {
  const prev = useRef(person.patience);
  const [delta, setDelta] = useState<number | null>(null);

  useEffect(() => {
    const diff = person.patience - prev.current;
    prev.current = person.patience;
    if (diff === 0) return;
    setDelta(diff);
    const timer = setTimeout(() => setDelta(null), 1600);
    return () => clearTimeout(timer);
  }, [person.patience]);

  const lit = Math.round((person.patience / 100) * SEGMENTS);
  const { on, glow } = tone(person.patience);
  const spent = person.patience <= 0;

  return (
    <div className="border-t border-rule pt-3 first:border-t-0 first:pt-0">
      <div className="flex items-baseline justify-between gap-2">
        <div className="flex items-baseline gap-2 truncate">
          <span className="text-[13px] font-bold text-ink">{person.name}</span>
          <span className="chamber-label shrink-0">
            {INTERVIEW_TYPE_LABEL[person.type]}
          </span>
        </div>
        <div className="flex items-baseline gap-1.5">
          {delta !== null ? (
            <span
              className={`chamber-readout text-[12px] ${delta < 0 ? "text-danger" : "text-ok"}`}
            >
              {delta > 0 ? `+${delta}` : delta}
            </span>
          ) : null}
          <span
            className={`chamber-readout text-[15px] ${spent ? "text-danger blink" : "text-dim"}`}
          >
            {person.patience}
          </span>
        </div>
      </div>

      <div
        className="mt-1.5 flex gap-px"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={person.patience}
        aria-label={`${person.name}的耐心值`}
      >
        {Array.from({ length: SEGMENTS }, (_, i) => (
          <span
            key={i}
            className={`h-2.5 flex-1 transition-all duration-500 ease-out ${
              i < lit ? `${on} ${glow}` : "bg-rule"
            }`}
            style={{ transitionDelay: `${(SEGMENTS - i) * 9}ms` }}
          />
        ))}
      </div>

      <p className="mt-1.5 text-[12px] leading-5 text-faint">{person.focus}</p>
    </div>
  );
}
