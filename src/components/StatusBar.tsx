import type { Stage } from "../useChamber";
import type { Mode } from "../api/engine";
import { speechSynthesisAvailable } from "../api/voice";

const STAGES: Array<{ id: Stage; name: string }> = [
  { id: "intake", name: "取证" },
  { id: "live", name: "舱内" },
  { id: "debrief", name: "复盘" },
];

export function StatusBar({
  stage,
  mode,
  onMode,
  voiceOn,
  onVoice,
  onSettings,
  lockMode,
  voiceChatOpen,
  onVoiceChat,
}: {
  stage: Stage;
  mode: Mode;
  onMode: (mode: Mode) => void;
  voiceOn: boolean;
  onVoice: (on: boolean) => void;
  onSettings: () => void;
  lockMode: boolean;
  voiceChatOpen: boolean;
  onVoiceChat: (open: boolean) => void;
}) {
  const index = STAGES.findIndex((s) => s.id === stage);
  // 实战模式念题由服务器合成，浏览器没有 SpeechSynthesis 也能出声。
  const speakAvailable = mode === "live" || speechSynthesisAvailable();

  return (
    <header className="sticky top-0 z-30 border-b border-rule bg-panel/90 shadow-[0_10px_26px_color-mix(in_srgb,var(--color-ink)_6%,transparent)] backdrop-blur-[16px]">
      <div className="mx-auto flex h-12 max-w-[1220px] items-center gap-5 px-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span
            className={`h-2 w-2 shrink-0 rounded-[1px] ${
              stage === "live" ? "bg-signal blink" : "bg-rule-bright"
            }`}
            aria-hidden
          />
          <span className="text-[13px] font-bold tracking-tight">面试压力测试舱</span>
        </div>

        <nav aria-label="流程" className="hidden items-center gap-1 md:flex">
          {voiceChatOpen ? (
            <span className="chamber-label rounded-pill bg-signal-soft px-2.5 py-1 text-signal-ink">
              语音对话
            </span>
          ) : (
            STAGES.map((s, i) => (
              <span
                key={s.id}
                aria-current={s.id === stage ? "step" : undefined}
                className={`chamber-label px-2 py-1 ${
                  i === index
                    ? "rounded-pill bg-signal-soft text-signal-ink"
                    : i < index
                      ? "text-dim"
                      : "text-faint"
                }`}
              >
                {i + 1}. {s.name}
              </span>
            ))
          )}
        </nav>

        <div className="ml-auto flex items-center gap-1.5">
          {voiceChatOpen ? (
            <button
              type="button"
              onClick={() => onVoiceChat(false)}
              className="chamber-label rounded-pill border border-rule px-3 py-1 text-faint transition-colors hover:border-rule-bright hover:text-dim"
            >
              返回面试
            </button>
          ) : (
            <>
              <div
                className="flex overflow-hidden rounded-pill border border-rule"
                role="group"
                aria-label="运行模式"
              >
                {(["demo", "live"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    disabled={lockMode}
                    onClick={() => onMode(m)}
                    aria-pressed={m === mode}
                    title={
                      m === "live"
                        ? "实战模式：简历分析、问答和语音识别统一走服务器"
                        : "演示模式：走预置剧本，不需要任何密钥"
                    }
                    className={`chamber-label px-2.5 py-1 transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                      m === mode ? "bg-signal-soft text-signal-ink" : "text-faint hover:text-dim"
                    }`}
                  >
                    {m === "demo" ? "演示" : "实战"}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => onVoice(!voiceOn)}
                disabled={!speakAvailable}
                aria-pressed={voiceOn}
                title={
                  speakAvailable
                    ? voiceOn
                      ? "关闭面试官朗读，不影响打字和录音回答"
                      : "开启面试官朗读"
                    : "这台浏览器没有语音合成"
                }
                className="chamber-label rounded-pill border border-rule px-3 py-1 text-faint transition-colors hover:border-rule-bright hover:text-dim disabled:cursor-not-allowed disabled:opacity-40"
              >
                语音 {voiceOn && speakAvailable ? "开" : "关"}
              </button>

              <button
                type="button"
                onClick={() => onVoiceChat(true)}
                className="chamber-label rounded-pill border border-signal-edge px-3 py-1 text-signal-ink transition-colors hover:bg-signal-soft"
              >
                语音对话
              </button>

              <button
                type="button"
                onClick={onSettings}
                className="chamber-label rounded-pill border border-rule px-3 py-1 text-faint transition-colors hover:border-rule-bright hover:text-dim"
              >
                设置
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
