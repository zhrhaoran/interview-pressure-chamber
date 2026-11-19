import { useCallback, useEffect, useRef, useState } from "react";
import type { Chamber } from "../useChamber";
import type { AnswerEvaluation, QuestionTurn } from "../types";
import { DIMENSION_LABEL } from "../types";
import { scriptedAnswerFor } from "../useChamber";
import { mergeVoiceTranscript, MicRecorder, transcribeAudio, ttsSpeak } from "../api/voice";
import { isChamberError } from "../api/errors";
import { PatienceGauge } from "../components/PatienceGauge";
import { Typewriter } from "../components/Typewriter";
import { Button, ScoreDial, SectionTitle, Tag } from "../components/ui";

export function Live({ chamber }: { chamber: Chamber }) {
  const { currentTurn, turns, interviewers, voiceOn } = chamber;
  const [autoDemo, setAutoDemo] = useState(chamber.mode === "demo");

  const replayEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!currentTurn || !voiceOn) return;
    void ttsSpeak(currentTurn.question);
  }, [currentTurn, voiceOn]);

  useEffect(() => {
    replayEnd.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns.length]);

  const activeId = currentTurn?.interviewerId;
  const speaker = interviewers.find((p) => p.id === activeId);
  const lastAnswered = turns[turns.length - 1];

  return (
    <div className="mx-auto max-w-[1220px] px-4 sm:px-6 lg:flex lg:h-[calc(100dvh-3rem)] lg:flex-col">
      <div className="grid gap-5 py-6 lg:min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_276px]">
        <div className="flex flex-col gap-4 lg:min-h-0">
          {lastAnswered?.evaluation ? (
            <LastVerdict
              evaluation={lastAnswered.evaluation}
              speakerName={
                interviewers.find((p) => p.id === lastAnswered.interviewerId)?.name ?? "面试官"
              }
            />
          ) : null}

          {currentTurn ? (
            <QuestionPanel
              turn={currentTurn}
              speakerName={speaker?.name ?? "面试官"}
              onSpoken={() => {
                if (voiceOn) void ttsSpeak(currentTurn.question);
              }}
            />
          ) : (
            <Curtain
              exhausted={chamber.exhausted}
              onDone={chamber.finish}
              busy={!!chamber.busy}
            />
          )}

          <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1">
            <SectionTitle aside={<span className="chamber-label">{turns.length} 轮已答</span>}>
              问答回放
            </SectionTitle>
            {turns.length === 0 ? (
              <p className="mt-3 text-[13px] leading-6 text-dim">
                还没有记录。回答一次，这里就会攒下你被追问的全过程。
              </p>
            ) : (
              <ol className="mt-1 divide-y divide-rule">
                {turns.map((turn) => (
                  <ReplayRow key={turn.id} turn={turn} chamber={chamber} />
                ))}
              </ol>
            )}
            <div ref={replayEnd} />
          </div>

          {currentTurn ? (
            <Composer
              key={currentTurn.id}
              chamber={chamber}
              busy={!!chamber.busy}
              autoDemo={autoDemo}
              onAutoDemo={() => setAutoDemo(true)}
              prefilled={autoDemo ? scriptedAnswerFor(currentTurn.id) : ""}
            />
          ) : null}
        </div>

        <aside className="chamber-panel riveted h-fit space-y-4 p-4 lg:sticky lg:top-4">
          <div>
            <SectionTitle aside={<span className="chamber-label">0-100</span>}>
              耐心仪表
            </SectionTitle>
          </div>
          <div className="space-y-3.5">
            {interviewers.map((person) => (
              <PatienceGauge key={person.id} person={person} />
            ))}
          </div>
          <p className="border-t border-rule pt-3 text-[12px] leading-5 text-dim">
            耐心掉到 0 的那一位，会提前收掉对你的追问。
            {interviewers.length > 0 ? (
              <>
                {" "}
                现在最低的是
                <span className="text-warn-ink">
                  {interviewers.reduce((a, b) => (b.patience < a.patience ? b : a)).name}
                </span>
                。
              </>
            ) : null}
          </p>
        </aside>
      </div>
    </div>
  );
}

/** 刚那一轮的判定：核心循环的即时回报，不该藏进折叠行里。 */
function LastVerdict({
  evaluation,
  speakerName,
}: {
  evaluation: AnswerEvaluation;
  speakerName: string;
}) {
  return (
    <section className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-chamber border-l-2 border-l-rule-bright bg-panel px-3 py-2">
      <span className="chamber-label">{speakerName} 判定</span>
      <span className="text-[12px] text-dim">{DIMENSION_LABEL[evaluation.dimension]}</span>
      <ScoreDial score={evaluation.score} />
      <span className="flex flex-wrap gap-1.5">
        {evaluation.tags.map((t, i) => (
          <Tag key={`${t}-${i}`}>{t}</Tag>
        ))}
      </span>
      {evaluation.patienceDelta !== 0 ? (
        <span
          className={`chamber-readout ml-auto text-[13px] ${
            evaluation.patienceDelta < 0 ? "text-danger-ink" : "text-ok-ink"
          }`}
        >
          耐心 {evaluation.patienceDelta > 0 ? "+" : ""}
          {evaluation.patienceDelta}
        </span>
      ) : null}
    </section>
  );
}

function QuestionPanel({
  turn,
  speakerName,
  onSpoken,
}: {
  turn: QuestionTurn;
  speakerName: string;
  onSpoken: () => void;
}) {
  return (
    <section className="chamber-panel riveted border-l-2 border-l-signal p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="chamber-label">
          <span className="text-signal-ink">{speakerName}</span> 正在问你
        </p>
        <button
          type="button"
          onClick={onSpoken}
          className="chamber-label text-faint underline decoration-rule-bright underline-offset-4 hover:text-dim"
        >
          再说一遍
        </button>
      </div>
      <div className="mt-2.5">
        {/* 朗读由轮次切换触发，落字动画结束时不再重播一遍 */}
        <Typewriter text={turn.question} />
      </div>
      {turn.resumeRef || turn.jdRef ? (
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-rule pt-2.5">
          {turn.resumeRef ? (
            <p className="text-[12px] leading-5 text-dim">
              <span className="chamber-label mr-1.5">出处</span>
              {turn.resumeRef}
            </p>
          ) : null}
          {turn.jdRef ? (
            <p className="text-[12px] leading-5 text-dim">
              <span className="chamber-label mr-1.5">对标</span>
              JD {turn.jdRef}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function ReplayRow({ turn, chamber }: { turn: QuestionTurn; chamber: Chamber }) {
  const ev = turn.evaluation;
  const person = chamber.interviewers.find((p) => p.id === turn.interviewerId);
  const [open, setOpen] = useState(false);
  return (
    <li className="py-3">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-baseline gap-2.5 text-left"
      >
        <span className="chamber-label shrink-0">{person?.name ?? "面试官"}</span>
        <span
          className={`min-w-0 flex-1 truncate text-[13px] ${open ? "" : "text-dim"} ${
            turn.resumeRef ? "" : "text-ink"
          }`}
        >
          {turn.question}
        </span>
        {ev ? (
          <span className="shrink-0">
            <Tag tone={ev.score >= 4 ? "ok" : ev.score >= 3 ? "warn" : "danger"}>
              {ev.score}/5
            </Tag>
          </span>
        ) : null}
      </button>
      {open ? (
        <div className="mt-2.5 space-y-2 border-l border-rule pl-3">
          <p className="text-[13px] leading-6 text-dim">{turn.question}</p>
          <div>
            <p className="chamber-label mb-0.5">你的回答</p>
            <p className="text-[13px] leading-6 text-ink">{turn.answer}</p>
          </div>
          {ev ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="chamber-label mr-1">{DIMENSION_LABEL[ev.dimension]}</span>
              {ev.tags.map((t, i) => (
                <Tag key={`${t}-${i}`}>{t}</Tag>
              ))}
              {ev.followUpQuestion ? (
                <span className="text-[12px] leading-5 text-dim">
                  下一句压过来：{ev.followUpQuestion}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

function Curtain({
  exhausted,
  onDone,
  busy,
}: {
  exhausted: boolean;
  onDone: () => void;
  busy: boolean;
}) {
  return (
    <section className="chamber-panel riveted border-l-2 border-l-signal p-5">
      <p className="chamber-label text-signal-ink">{exhausted ? "题单问完" : "舱门打开"}</p>
      <h2 className="mt-2 text-[19px] font-bold leading-snug tracking-tight">
        这一场到这里就结束了。
      </h2>
      <p className="mt-1.5 max-w-[46ch] text-[13px] leading-6 text-dim">
        继续硬撑只会让耐心值变成 0 之后的沉默。去复盘，看看刚才哪一句经不起追问。
      </p>
      <div className="mt-4">
        <Button variant="primary" onClick={onDone} disabled={busy}>
          {busy ? "汇总中" : "结束并生成复盘"}
        </Button>
      </div>
    </section>
  );
}

function Composer({
  chamber,
  busy,
  prefilled,
  autoDemo,
  onAutoDemo,
}: {
  chamber: Chamber;
  busy: boolean;
  prefilled: string;
  autoDemo: boolean;
  onAutoDemo: () => void;
}) {
  const [text, setText] = useState(prefilled);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [voiceError, setVoiceError] = useState("");
  const mic = useRef<MicRecorder | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const box = useRef<HTMLTextAreaElement>(null);

  const stopAndTranscribe = useCallback(async () => {
    window.clearInterval(timer.current);
    setRecording(false);
    const recorder = mic.current;
    mic.current = null;
    if (!recorder) return;
    setSeconds(0);
    try {
      const blob = await recorder.stop();
      const { text: spoken } = await transcribeAudio(blob, chamber.asrKey());
      setText((prev) =>
        prev.trim() && prev.trim() === prefilled.trim()
          ? spoken
          : mergeVoiceTranscript(prev, spoken),
      );
      setVoiceError("");
    } catch (err) {
      if (isChamberError(err)) {
        setVoiceError(err.message);
        chamber.onVoiceFailure(err);
      } else {
        setVoiceError("录音没成功，改用打字回答。");
      }
    }
  }, [chamber, prefilled]);

  const startRecording = useCallback(async () => {
    setVoiceError("");
    try {
      mic.current = await MicRecorder.start();
      setRecording(true);
      timer.current = window.setInterval(
        () => setSeconds((s) => s + 1),
        1000,
      );
    } catch (err) {
      chamber.onVoiceFailure(err);
    }
  }, [chamber]);

  // 轮次切换或离开舱内页时，麦克风要真的放掉，否则系统录音指示灯一直亮着
  useEffect(
    () => () => {
      window.clearInterval(timer.current);
      mic.current?.stop().catch(() => undefined);
      mic.current = null;
    },
    [],
  );

  const send = () => {
    if (!text.trim() || busy) return;
    setText("");
    chamber.submitAnswer(text);
  };

  return (
    <section className="chamber-panel p-3">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor="answer" className="chamber-label">
          回答
        </label>
        {chamber.mode === "demo" && !autoDemo ? (
          <button
            type="button"
            onClick={() => {
              onAutoDemo();
              setText(prefilled);
              box.current?.focus();
            }}
            className="chamber-label text-faint underline decoration-rule-bright underline-offset-4 hover:text-dim"
          >
            填入这一轮的示例回答
          </button>
        ) : null}
      </div>

      <textarea
        id="answer"
        ref={box}
        value={text}
        disabled={busy}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
            e.preventDefault();
            send();
          }
        }}
        rows={3}
        placeholder="说清做了什么、怎么衡量、代价是什么……"
        className="chamber-field mt-2 w-full resize-y px-3 py-2.5 text-[14px] leading-6 disabled:opacity-50"
      />

      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        {chamber.micOn ? (
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              void startRecording();
            }}
            onPointerUp={() => void stopAndTranscribe()}
            onPointerLeave={() => recording && void stopAndTranscribe()}
            onPointerCancel={() => recording && void stopAndTranscribe()}
            aria-live="polite"
            className={`inline-flex select-none items-center gap-2 rounded-chamber border px-3.5 py-2 text-[13px] font-bold transition-colors ${
              recording
                ? "border-danger bg-danger text-panel"
                : "border-rule bg-raised text-dim hover:border-rule-bright"
            }`}
          >
            <span
              aria-hidden
              className={`h-1.5 w-1.5 rounded-full ${recording ? "bg-danger blink" : "bg-faint"}`}
            />
            {recording ? `松开发送 · ${seconds}s` : "按住说话"}
          </button>
        ) : null}

        <Button variant="primary" onClick={send} disabled={!text.trim() || busy}>
          {busy ? chamber.busy : "提交回答"}
        </Button>

        <span className="chamber-label ml-auto hidden sm:block">Ctrl / ⌘ + Enter</span>

        <Button onClick={chamber.finish} disabled={busy} title="提前结束这一场">
          撑不住，先复盘
        </Button>
      </div>

      {voiceError ? (
        <p className="mt-2 text-[12px] leading-5 text-warn-ink">{voiceError}</p>
      ) : null}
    </section>
  );
}
