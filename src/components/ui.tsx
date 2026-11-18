import type { ReactNode } from "react";

export function Label({ children }: { children: ReactNode }) {
  return <div className="chamber-label">{children}</div>;
}

type ButtonProps = {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  variant?: "primary" | "ghost" | "danger";
  type?: "button" | "submit";
  title?: string;
  full?: boolean;
};

export function Button({
  children,
  onClick,
  disabled,
  variant = "ghost",
  type = "button",
  title,
  full,
}: ButtonProps) {
  const skin =
    variant === "primary"
      ? "bg-signal-ink text-panel border-signal-ink hover:bg-signal-strong font-bold"
      : variant === "danger"
        ? "bg-transparent text-danger-ink border-danger-edge hover:bg-danger-soft"
        : "bg-raised text-ink border-rule hover:border-rule-bright";
  return (
    <button
      type={type}
      title={title}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 rounded-pill border px-4 py-2 text-sm transition-colors ${skin} disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-rule ${
        full ? "w-full" : ""
      }`}
    >
      {children}
    </button>
  );
}

const TAG_TONE = {
  ok: "border-ok-edge bg-ok-soft text-ok-ink",
  warn: "border-warn-edge bg-warn-soft text-warn-ink",
  danger: "border-danger-edge bg-danger-soft text-danger-ink",
  neutral: "border-rule bg-raised text-dim",
} as const;

export function Tag({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: keyof typeof TAG_TONE;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-pill border px-1.5 py-px font-mono text-[11px] leading-5 ${TAG_TONE[tone]}`}
    >
      {children}
    </span>
  );
}

export function ScoreDial({ score }: { score: number }) {
  const tone = score >= 4 ? "text-ok-ink" : score >= 3 ? "text-signal-ink" : "text-danger-ink";
  return (
    <span className={`chamber-readout text-[22px] ${tone}`} aria-label={`得分 ${score} 分，满分 5 分`}>
      {score}
      <span className="text-[11px] font-medium text-faint">/5</span>
    </span>
  );
}

export function SectionTitle({
  children,
  aside,
}: {
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-rule pb-2">
      <h2 className="text-[15px] font-bold tracking-tight text-ink">{children}</h2>
      {aside ? <div className="shrink-0">{aside}</div> : null}
    </div>
  );
}
