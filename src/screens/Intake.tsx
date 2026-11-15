import { useRef, useState } from "react";
import type { Chamber } from "../useChamber";
import type { InterviewType, PressureLevel } from "../types";
import {
  INTERVIEW_TYPE_LABEL,
  PRESSURE_HINT,
  PRESSURE_LABEL,
} from "../types";
import { DEMO_SESSION } from "../api/demoSession";
import { ACCEPTED_EXTENSIONS, parseResumeFile } from "../api/parse";
import { hasLlmKey } from "../keys";
import { SAMPLE_JD, SAMPLE_RESUME } from "../samples";
import { Button, Label } from "../components/ui";

const TYPES = Object.keys(INTERVIEW_TYPE_LABEL) as InterviewType[];
const LEVELS = Object.keys(PRESSURE_LABEL) as PressureLevel[];

export function Intake({ chamber }: { chamber: Chamber }) {
  return (
    <div className="mx-auto max-w-[1220px] px-4 pb-28 pt-8 sm:px-6">
      <h1 className="max-w-[30ch] text-[27px] leading-[1.35] font-bold tracking-tight sm:text-[32px]">
        把简历和目标 JD 投进舱里
      </h1>
      <p className="mt-2 max-w-[52ch] text-[14px] leading-7 text-dim">
        三位面试官各拿一条线索往下问，每答一句，他们的耐心值往下掉。
        撑不住之前，先在这里撑一遍。
      </p>

      <div className="mt-8 grid items-start gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <DocSlot
            title="简历投放口"
            hint="解析全部发生在这台浏览器里，文件不上传。"
            placeholder="把简历正文粘进来，或者拖一份文件进来……"
            text={chamber.resumeText}
            onText={chamber.setResumeText}
            sample={SAMPLE_RESUME}
            sampleLabel="载入示例简历"
            lines={11}
          />
          <DocSlot
            title="目标 JD"
            hint="面试官会拿它逐条回你的简历里找证据。"
            placeholder="粘贴岗位要求，一行一条最好……"
            text={chamber.jdText}
            onText={chamber.setJdText}
            sample={SAMPLE_JD}
            sampleLabel="载入示例 JD"
            lines={7}
          />
        </div>

        <Briefing chamber={chamber} />
      </div>

      <Hatch chamber={chamber} />
    </div>
  );
}

function DocSlot({
  title,
  hint,
  placeholder,
  text,
  onText,
  sample,
  sampleLabel,
  lines,
}: {
  title: string;
  hint: string;
  placeholder: string;
  text: string;
  onText: (v: string) => void;
  sample: string;
  sampleLabel: string;
  lines: number;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [parsed, setParsed] = useState<{ name: string; pages: number; chars: number } | null>(null);
  const [slotError, setSlotError] = useState("");

  const take = async (file: File | undefined) => {
    if (!file) return;
    setSlotError("");
    try {
      const doc = await parseResumeFile(file);
      if (!doc.text.trim()) {
        setSlotError(`${file.name} 里没提取到文字，可能是扫描版，改用粘贴。`);
        return;
      }
      onText(doc.text);
      setParsed({ name: file.name, pages: doc.pages, chars: doc.text.length });
    } catch (err) {
      setSlotError(err instanceof Error ? err.message : "解析失败");
    }
  };

  return (
    <section className="chamber-panel riveted p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="text-[15px] font-bold">{title}</h2>
        <p className="text-[12px] text-faint">{hint}</p>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void take(e.dataTransfer.files?.[0]);
        }}
        className={`mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-chamber border border-dashed px-3 py-2.5 transition-colors ${
          dragging ? "border-signal bg-signal/8" : "border-rule"
        }`}
      >
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="text-[13px] font-bold text-signal underline decoration-signal/40 underline-offset-4 hover:decoration-signal"
        >
          选择文件
        </button>
        <span className="chamber-label">或拖进来 · {ACCEPTED_EXTENSIONS}</span>
        <input
          ref={input}
          type="file"
          accept={ACCEPTED_EXTENSIONS}
          aria-label={`${title}：选择本地文件`}
          className="sr-only"
          onChange={(e) => {
            void take(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {parsed ? (
          <span className="ml-auto font-mono text-[11px] text-ok">
            已解析 {parsed.pages} 页 / {parsed.chars} 字 · {parsed.name}
          </span>
        ) : (
          <button
            type="button"
            onClick={() => {
              onText(sample);
              setParsed(null);
              setSlotError("");
            }}
            className="chamber-label ml-auto text-faint underline decoration-rule-bright underline-offset-4 hover:text-dim"
          >
            {sampleLabel}
          </button>
        )}
      </div>

      {slotError ? (
        <p className="mt-2 text-[12px] leading-5 text-danger">{slotError}</p>
      ) : null}

      <textarea
        value={text}
        onChange={(e) => onText(e.target.value)}
        placeholder={placeholder}
        spellCheck={false}
        rows={lines}
        className="chamber-field mt-2 w-full resize-y px-3 py-2.5 text-[13px] leading-6 text-dim"
      />
    </section>
  );
}

function Briefing({ chamber }: { chamber: Chamber }) {
  const live = chamber.mode === "live";
  return (
    <section className="chamber-panel p-4">
      <Label>面试类型</Label>
      <div className="mt-2.5 grid gap-1.5">
        {TYPES.map((type) => {
          const on = chamber.types.includes(type);
          const persona = DEMO_SESSION.interviewers.find((p) => p.type === type);
          return (
            <button
              key={type}
              type="button"
              onClick={() => chamber.toggleType(type)}
              aria-pressed={on}
              className={`flex items-start gap-2.5 rounded-chamber border px-3 py-2 text-left transition-colors ${
                on ? "border-signal/55 bg-signal/8" : "border-rule hover:border-rule-bright"
              }`}
            >
              <span
                aria-hidden
                className={`mt-[7px] h-1.5 w-1.5 shrink-0 rounded-[1px] ${on ? "bg-signal" : "bg-rule-bright"}`}
              />
              <span className="min-w-0">
                <span className={`block text-[13px] font-bold ${on ? "text-ink" : "text-dim"}`}>
                  {INTERVIEW_TYPE_LABEL[type]}
                  {persona ? ` · ${persona.name}` : ""}
                </span>
                {persona && !live ? (
                  <span className="block text-[12px] leading-5 text-faint">{persona.focus}</span>
                ) : null}
              </span>
            </button>
          );
        })}
      </div>
      {live ? (
        <p className="mt-2 text-[12px] leading-5 text-faint">
          实战模式下，面试官画像由引擎按你的简历生成，这里的名字只是演示名册。
        </p>
      ) : null}

      <div className="mt-6">
        <Label>压力等级</Label>
        <div className="mt-2.5 flex overflow-hidden rounded-chamber border border-rule">
          {LEVELS.map((level) => (
            <button
              key={level}
              type="button"
              onClick={() => chamber.setPressure(level)}
              aria-pressed={chamber.pressure === level}
              className={`flex-1 px-2 py-2 text-[12px] font-bold transition-colors ${
                chamber.pressure === level
                  ? level === "hell"
                    ? "bg-danger/18 text-danger"
                    : "bg-signal/14 text-signal"
                  : "text-faint hover:bg-raised hover:text-dim"
              }`}
            >
              {PRESSURE_LABEL[level]}
            </button>
          ))}
        </div>
        <p className="mt-2 text-[12px] leading-5 text-faint">{PRESSURE_HINT[chamber.pressure]}</p>
      </div>

      <div className="mt-6 border-t border-rule pt-3">
        {live && !hasLlmKey() ? (
          <button
            type="button"
            onClick={() => chamber.setSettingsOpen(true)}
            className="text-left text-[12px] leading-5 text-warn underline decoration-warn/40 underline-offset-4"
          >
            实战模式还缺模型密钥，点这里填
          </button>
        ) : (
          <p className="text-[12px] leading-5 text-faint">
            演示模式不需要任何密钥，简历和 JD 的内容都不影响剧本走向。
          </p>
        )}
      </div>
    </section>
  );
}

function Hatch({ chamber }: { chamber: Chamber }) {
  const ready = chamber.resumeText.trim().length > 0 && chamber.jdText.trim().length > 0;
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-rule bg-hull/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1220px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5 sm:px-6">
        <Button
          variant="primary"
          disabled={!ready || !!chamber.busy}
          onClick={chamber.enterChamber}
        >
          {chamber.busy ? chamber.busy : "关舱门，开始压力测试"}
        </Button>
        <p className="text-[12px] leading-5 text-faint">
          {ready
            ? "接下来抽取简历画像、逐条比对 JD、生成面试官团，大约三秒。"
            : "简历和目标 JD 都齐了才能关舱门。"}
        </p>
      </div>
    </div>
  );
}
