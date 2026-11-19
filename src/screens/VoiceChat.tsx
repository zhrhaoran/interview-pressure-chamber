import { useCallback, useEffect, useRef, useState } from "react";
import {
  chatWithQwen,
  getVoiceHealth,
  resetVoiceChat,
  speechToText,
  textToSpeech,
  type VoiceHealth,
} from "../api/voiceChat";
import { MicRecorder } from "../api/voice";
import { Button, SectionTitle, Tag } from "../components/ui";

interface Message {
  id: string;
  role: "user" | "assistant";
  text: string;
  audioUrl?: string;
}

type Step = "idle" | "recording" | "stt" | "chat" | "tts";

const STEP_LABEL: Record<Step, string> = {
  idle: "按住说话",
  recording: "正在录音",
  stt: "语音 → 文本",
  chat: "千问处理文本",
  tts: "文本 → 语音",
};

const MODEL_LABEL = {
  asr: "SenseVoiceSmall",
  llm: "千问",
  tts: "Kokoro v1.1-zh",
} as const;

export function VoiceChat({ onBack }: { onBack: () => void }) {
  const [health, setHealth] = useState<VoiceHealth | null>(null);
  const [healthError, setHealthError] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [step, setStep] = useState<Step>("idle");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const recorder = useRef<MicRecorder | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const audio = useRef<HTMLAudioElement | null>(null);
  const audioUrls = useRef<string[]>([]);
  const stopping = useRef(false);

  const refreshHealth = useCallback(async () => {
    try {
      setHealth(await getVoiceHealth());
      setHealthError("");
    } catch (err) {
      setHealthError(err instanceof Error ? err.message : "语音后端不可用");
    }
  }, []);

  useEffect(() => {
    void refreshHealth();
    return () => {
      window.clearInterval(timer.current);
      audio.current?.pause();
      recorder.current?.stop().catch(() => undefined);
      for (const url of audioUrls.current) URL.revokeObjectURL(url);
    };
  }, []);

  const play = useCallback(async (url: string) => {
    audio.current?.pause();
    const player = new Audio(url);
    audio.current = player;
    try {
      await player.play();
    } catch {
      // 浏览器可能拦截自动播放，消息里的 audio 控件仍可手动播放。
    }
  }, []);

  const sendAudio = useCallback(async () => {
    if (stopping.current) return;
    const mic = recorder.current;
    recorder.current = null;
    if (!mic) return;
    stopping.current = true;
    window.clearInterval(timer.current);
    setSeconds(0);
    setError("");

    try {
      const blob = await mic.stop();
      if (blob.size < 1024) {
        throw new Error("录音太短，请按住按钮说完整一句话");
      }
      setStep("stt");
      const transcript = await speechToText(blob);
      setMessages((current) => [
        ...current,
        { id: `u-${Date.now()}`, role: "user", text: transcript },
      ]);

      setStep("chat");
      const answer = await chatWithQwen(transcript, sessionId);
      setSessionId(answer.sessionId);

      setStep("tts");
      const speech = await textToSpeech(answer.reply);
      const audioUrl = URL.createObjectURL(speech);
      audioUrls.current.push(audioUrl);
      setMessages((current) => [
        ...current,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: answer.reply,
          audioUrl,
        },
      ]);
      void play(audioUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "语音链路执行失败");
    } finally {
      setStep("idle");
      stopping.current = false;
    }
  }, [play, sessionId]);

  const startRecording = useCallback(async () => {
    if (step !== "idle" || stopping.current) return;
    setError("");
    try {
      recorder.current = await MicRecorder.start();
      setStep("recording");
      setSeconds(0);
      timer.current = window.setInterval(
        () => setSeconds((value) => value + 1),
        1000,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "无法开始录音");
    }
  }, [step]);

  const reset = useCallback(async () => {
    audio.current?.pause();
    for (const url of audioUrls.current) URL.revokeObjectURL(url);
    audioUrls.current = [];
    setMessages([]);
    setError("");
    if (sessionId) {
      try {
        await resetVoiceChat(sessionId);
      } catch {
        // 本地对话已经清空，后端会话过期不需要阻塞用户。
      }
    }
    setSessionId(null);
  }, [messages, sessionId]);

  const ready = health?.status === "ok";
  const busy = step === "stt" || step === "chat" || step === "tts";

  return (
    <main className="mx-auto grid max-w-[1220px] gap-4 px-4 py-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_300px]">
      <section className="chamber-panel min-h-[560px] p-5">
        <SectionTitle
          aside={
            <button
              type="button"
              onClick={onBack}
              className="chamber-label text-faint hover:text-dim"
            >
              返回面试
            </button>
          }
        >
          语音对话链路
        </SectionTitle>

        <p className="mt-3 text-[13px] leading-6 text-dim">
          按住说话，依次完成语音识别、千问处理与开源模型语音合成。
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          <Tag tone={health?.asr.ready ? "ok" : "danger"}>
            {MODEL_LABEL.asr}
          </Tag>
          <Tag tone={health?.llm.ready ? "ok" : "danger"}>
            {MODEL_LABEL.llm}
          </Tag>
          <Tag tone={health?.tts.ready ? "ok" : "danger"}>
            {MODEL_LABEL.tts}
          </Tag>
        </div>

        {healthError ? (
          <div className="mt-3 rounded-chamber border border-danger-edge bg-danger-soft px-3 py-2 text-[12px] leading-5 text-danger-ink">
            {healthError}
            <button
              type="button"
              onClick={() => void refreshHealth()}
              className="ml-2 underline underline-offset-4"
            >
              重试
            </button>
          </div>
        ) : health && !ready ? (
          <div className="mt-3 rounded-chamber border border-warn-edge bg-warn-soft px-3 py-2 text-[12px] leading-5 text-warn-ink">
            {health.asr.detail}；{health.llm.detail}；{health.tts.detail}
          </div>
        ) : null}

        <div className="mt-5 min-h-[330px] space-y-4">
          {messages.length === 0 ? (
            <div className="grid min-h-[300px] place-items-center rounded-chamber border border-dashed border-rule bg-panel/40 p-8 text-center">
              <div>
                <p className="text-[15px] font-bold">说一句话，走完整条链路</p>
                <p className="mt-2 text-[13px] leading-6 text-dim">
                  SenseVoice 转写你的问题，千问生成回答，Kokoro 把回答读出来。
                </p>
              </div>
            </div>
          ) : (
            messages.map((message) => (
              <article
                key={message.id}
                className={`max-w-[78%] rounded-chamber border px-4 py-3 ${
                  message.role === "user"
                    ? "ml-auto border-rule-bright bg-raised"
                    : "border-signal-edge bg-signal-soft"
                }`}
              >
                <p className="chamber-label mb-1 text-faint">
                  {message.role === "user" ? "你" : "语音助手"}
                </p>
                <p className="whitespace-pre-wrap text-[14px] leading-6">
                  {message.text}
                </p>
                {message.audioUrl ? (
                  <div className="mt-2 flex items-center gap-2">
                    <audio controls src={message.audioUrl} className="h-8 max-w-full" />
                    <button
                      type="button"
                      onClick={() => void play(message.audioUrl!)}
                      className="chamber-label shrink-0 text-signal-ink hover:text-signal-strong"
                    >
                      重播
                    </button>
                  </div>
                ) : null}
              </article>
            ))
          )}
        </div>

        {error ? (
          <p className="mt-3 rounded-chamber border border-danger-edge bg-danger-soft px-3 py-2 text-[12px] leading-5 text-danger-ink">
            {error}
          </p>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-rule pt-4">
          <button
            type="button"
            disabled={!ready || busy}
            onPointerDown={(event) => {
              event.preventDefault();
              void startRecording();
            }}
            onPointerUp={() => void sendAudio()}
            onPointerLeave={() => step === "recording" && void sendAudio()}
            onPointerCancel={() => step === "recording" && void sendAudio()}
            className={`inline-flex min-w-36 select-none items-center justify-center gap-2 rounded-chamber border px-5 py-3 text-sm font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
              step === "recording"
                ? "border-danger bg-danger text-panel"
                : "border-signal-ink bg-signal-ink text-panel"
            }`}
          >
            <span
              aria-hidden
              className={`h-2 w-2 rounded-full ${
                step === "recording" ? "bg-danger blink" : "bg-panel"
              }`}
            />
            {step === "recording" ? `松开发送 · ${seconds}s` : STEP_LABEL[step]}
          </button>

          <span className="chamber-label text-faint">
            {step === "recording"
              ? "语音 → 文本"
              : busy
                ? STEP_LABEL[step]
                : "一次录音 = 一条完整语音回复"}
          </span>

          <div className="ml-auto">
            <Button
              onClick={() => void reset()}
              disabled={busy || messages.length === 0}
            >
              新对话
            </Button>
          </div>
        </div>
      </section>

      <aside className="space-y-4">
        <section className="chamber-panel p-4">
          <p className="chamber-label text-signal-ink">当前链路</p>
          <ol className="mt-3 space-y-3 text-[12px] leading-5 text-dim">
            <li>
              <span className="text-ink">01 语音 → 文本</span>
              <br />
              SenseVoiceSmall，本地 ONNX 推理
            </li>
            <li>
              <span className="text-ink">02 文本 → 文本</span>
              <br />
              千问 OpenAI 兼容接口
            </li>
            <li>
              <span className="text-ink">03 文本 → 语音</span>
              <br />
              Kokoro v1.1-zh，本地 ONNX 推理
            </li>
          </ol>
        </section>

        <section className="chamber-panel p-4">
          <p className="chamber-label text-signal-ink">服务状态</p>
          <div className="mt-3 grid grid-cols-[1fr_auto] gap-2 text-[12px]">
            {(
              [
                ["语音识别", health?.asr],
                ["千问", health?.llm],
                ["语音合成", health?.tts],
              ] as const
            ).map(([label, status]) => (
              <div key={label} className="contents">
                <span className="text-dim">{label}</span>
                <Tag tone={status?.ready ? "ok" : "danger"}>
                  {status?.ready ? "就绪" : "未就绪"}
                </Tag>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[11px] leading-5 text-faint">
            音频只发送到你的语音后端；千问密钥保存在后端环境变量中。
          </p>
        </section>
      </aside>
    </main>
  );
}
