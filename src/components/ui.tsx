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
      ? "bg-signal text-hull border-signal hover:bg-[#ffb43a] font-bold"
      : variant === "danger"
        ? "bg-transparent text-danger border-danger/50 hover:bg-danger/10"
        : "bg-raised text-ink border-rule hover:border-rule-bright";
  return (
    <button
      type={type}
      title={title}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 rounded-chamber border px-4 py-2 text-sm transition-colors ${skin} disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-rule ${
        full ? "w-full" : ""
      }`}
    >
      {children}
    </button>
  );
}

const TAG_TONE = {
  ok: "border-ok/45 text-ok",
  warn: "border-warn/45 text-warn",
  danger: "border-danger/45 text-danger",
  neutral: "border-rule-bright text-dim",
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
      className={`inline-flex items-center rounded-chamber border px-1.5 py-px font-mono text-[11px] leading-5 ${TAG_TONE[tone]}`}
    >
      {children}
    </span>
  );
}

/** 标签本身不带语义判断，由调用方按评估结果决定颜色。 */
const NEGATIVE = ["被问穿", "回避量化", "数据没有可比性", "临场改口", "方案不确定", "以他人做法代替论证"];
const POSITIVE = ["有依据", "能区分", "主动暴露缺陷", "有自我评估", "能指出", "承认边界", "未强行编造", "正面回应", "回答直接"];

export function tagTone(text: string): keyof typeof TAG_TONE {
  if (NEGATIVE.some((k) => text.includes(k))) return "danger";
  if (POSITIVE.some((k) => text.includes(k))) return "ok";
  return "warn";
}

export function ScoreDial({ score }: { score: number }) {
  const tone = score >= 4 ? "text-ok" : score >= 3 ? "text-signal" : "text-danger";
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
