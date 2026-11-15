import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  InterviewType,
  JDRequirement,
  PressureLevel,
  QuestionTurn,
  ReportData,
  ResumeProfile,
  InterviewerPersona,
} from "./types";
import { getEngine, type Mode } from "./api/engine";
import { DEMO_SESSION } from "./api/demoSession";
import { ChamberError, ERROR_PRESENTATION, type ErrorCode } from "./api/errors";
import { configureVoice, setDemoTranscript, ttsStop } from "./api/voice";
import { readKey } from "./keys";

export type Stage = "intake" | "live" | "debrief";

export interface Notice {
  code: ErrorCode;
  headline: string;
  message: string;
  action: (typeof ERROR_PRESENTATION)[ErrorCode]["action"];
  retryable: boolean;
}

/** 演示模式下，每一轮的预置回答，用于「自动演示」和录音转写。 */
export function scriptedAnswerFor(turnId: string): string {
  return DEMO_SESSION.script.find((e) => e.turnId === turnId)?.scriptedAnswer ?? "";
}

export function useChamber() {
  const [stage, setStage] = useState<Stage>("intake");
  const [mode, setMode] = useState<Mode>("demo");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [resumeText, setResumeText] = useState("");
  const [jdText, setJdText] = useState("");
  const [types, setTypes] = useState<InterviewType[]>(["tech", "director", "hr"]);
  const [pressure, setPressure] = useState<PressureLevel>("standard");
  const [voiceOn, setVoiceOn] = useState(true);
  const [micOn, setMicOn] = useState(true);
  const asrFails = useRef(0);

  const [profile, setProfile] = useState<ResumeProfile | null>(null);
  const [requirements, setRequirements] = useState<JDRequirement[]>([]);
  const [sessionId, setSessionId] = useState("");
  const [interviewers, setInterviewers] = useState<InterviewerPersona[]>([]);
  const [turns, setTurns] = useState<QuestionTurn[]>([]);
  const [currentTurn, setCurrentTurn] = useState<QuestionTurn | null>(null);
  const [exhausted, setExhausted] = useState(false);
  const [report, setReport] = useState<ReportData | null>(null);

  const engine = useMemo(() => getEngine(mode), [mode]);

  useEffect(() => configureVoice(mode), [mode]);

  useEffect(() => {
    if (!voiceOn) ttsStop();
  }, [voiceOn]);

  /**
   * BYOK 约定：演示模式一个密钥都不读；实战模式每次调用现取，只作实参往下传，
   * 引擎与语音模块都不自己去碰 localStorage。
   */
  const llmKey = useCallback(() => (mode === "live" ? readKey("byok_llm") : ""), [mode]);
  const asrKey = useCallback(() => (mode === "live" ? readKey("byok_asr") : ""), [mode]);

  const raise = useCallback((err: unknown) => {
    if (err instanceof ChamberError) {
      const meta = ERROR_PRESENTATION[err.code];
      setNotice({
        code: err.code,
        headline: meta.headline,
        message: err.message,
        action: meta.action,
        retryable: err.retryable,
      });
      return;
    }
    setNotice({
      code: "E_LLM_TIMEOUT",
      headline: "遇到了没预料到的问题",
      message: err instanceof Error ? err.message : String(err),
      action: "retry",
      retryable: true,
    });
  }, []);

  const lastRun = useRef<{ label: string; fn: () => Promise<void> } | null>(null);

  const run = useCallback(
    async (label: string, fn: () => Promise<void>) => {
      lastRun.current = { label, fn };
      setBusy(label);
      setNotice(null);
      try {
        await fn();
      } catch (err) {
        raise(err);
      } finally {
        setBusy(null);
      }
    },
    [raise],
  );

  const retry = useCallback(() => {
    const last = lastRun.current;
    setNotice(null);
    if (last) void run(last.label, last.fn);
  }, [run]);

  /** 首页主按钮：抽取画像 → 比对 JD → 生成面试官团，三步走完后进入舱内。 */
  const enterChamber = useCallback(() => {
    const apiKey = llmKey();

    void run("读取简历画像", async () => {
      const nextProfile = await engine.extractProfile({ resumeText, apiKey });
      setProfile(nextProfile);

      setBusy("逐条比对 JD");
      const { requirements: reqs } = await engine.matchJD({
        profile: nextProfile,
        jdText,
        apiKey,
      });
      setRequirements(reqs);

      setBusy("生成面试官团");
      const opened = await engine.startInterview({
        profile: nextProfile,
        jdMatches: reqs,
        types,
        pressure,
        apiKey,
      });
      setSessionId(opened.sessionId);
      setInterviewers(opened.interviewers);
      setTurns([]);
      setExhausted(false);
      setCurrentTurn(opened.firstTurn);
      setDemoTranscript(scriptedAnswerFor(opened.firstTurn.id));
      setStage("live");
    });
  }, [engine, jdText, llmKey, pressure, resumeText, run, types]);

  const submitAnswer = useCallback(
    (answerText: string) => {
      if (!currentTurn) return;
      const trimmed = answerText.trim();
      if (!trimmed) return;
      const answered = currentTurn;

      void run("面试官正在组织下一句", async () => {
        const result = await engine.submitAnswer({
          sessionId,
          turnId: answered.id,
          answerText: trimmed,
          apiKey: llmKey(),
        });
        setTurns((prev) => [...prev, { ...answered, answer: trimmed, evaluation: result.evaluation }]);
        setInterviewers(result.interviewers);

        if (result.nextTurn) {
          setCurrentTurn(result.nextTurn);
          setDemoTranscript(scriptedAnswerFor(result.nextTurn.id));
        } else {
          setCurrentTurn(null);
          setExhausted(true);
        }
      });
    },
    [currentTurn, engine, llmKey, run, sessionId],
  );

  const finish = useCallback(() => {
    void run("汇总这一场", async () => {
      const summary = await engine.finishSession({ sessionId, apiKey: llmKey() });
      setReport({ ...summary, turns: turns.length ? turns : summary.turns });
      ttsStop();
      setStage("debrief");
    });
  }, [engine, llmKey, run, sessionId, turns]);

  const restart = useCallback(() => {
    ttsStop();
    asrFails.current = 0;
    setMicOn(true);
    setStage("intake");
    setNotice(null);
    setReport(null);
    setTurns([]);
    setCurrentTurn(null);
    setExhausted(false);
    setSessionId("");
  }, []);

  const toggleType = useCallback((type: InterviewType) => {
    setTypes((prev) =>
      prev.includes(type)
        ? prev.length > 1
          ? prev.filter((t) => t !== type)
          : prev
        : [...prev, type],
    );
  }, []);

  /**
   * M6 降级约定：识别失败累计 2 次才收起语音按钮，退化成纯文字，不阻塞流程；
   * 权限被拒（E_MIC_DENIED）没有重试意义，直接收。
   */
  const onVoiceFailure = useCallback(
    (err: unknown) => {
      raise(err);
      if (err instanceof ChamberError && err.code === "E_MIC_DENIED") {
        setMicOn(false);
        return;
      }
      asrFails.current += 1;
      if (asrFails.current >= 2) setMicOn(false);
    },
    [raise],
  );

  return {
    stage,
    mode,
    setMode,
    busy,
    notice,
    clearNotice: () => setNotice(null),
    settingsOpen,
    setSettingsOpen,
    resumeText,
    setResumeText,
    jdText,
    setJdText,
    types,
    toggleType,
    pressure,
    setPressure,
    voiceOn,
    setVoiceOn,
    micOn,
    asrKey,
    profile,
    requirements,
    interviewers,
    turns,
    currentTurn,
    exhausted,
    report,
    enterChamber,
    submitAnswer,
    finish,
    restart,
    retry,
    onVoiceFailure,
  };
}

export type Chamber = ReturnType<typeof useChamber>;
