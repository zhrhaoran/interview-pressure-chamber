import { useEffect, useState } from "react";
import { KEY_META, readKey, writeKey } from "../keys";
import { Button } from "./ui";

/** 面试模型已统一由服务器接入；这里只保留可选的本地 ASR 兜底密钥。 */
export function KeySettings({ onClose }: { onClose: () => void }) {
  const [asr, setAsr] = useState(() => readKey("byok_asr"));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const save = () => {
    writeKey("byok_asr", asr);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-hull/80 px-4 py-10 backdrop-blur-[2px]"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="本地备用设置"
        className="chamber-panel riveted w-full max-w-[560px] bg-panel p-5"
      >
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-[15px] font-bold">本地备用设置</h2>
          <button
            type="button"
            onClick={onClose}
            className="chamber-label text-faint hover:text-ink"
          >
            关闭
          </button>
        </div>

        <p className="mt-2 text-[13px] leading-6 text-dim">
          实战模式的简历分析、JD 匹配、面试问答和语音识别都由服务器统一接入千问，
          浏览器不需要保存模型密钥。下面的语音识别密钥仅在服务器识别服务不可用时，
          作为本机直连备用。
        </p>

        <div className="mt-5">
          <KeyField
            name="byok_asr"
            value={asr}
            onChange={setAsr}
            hint={KEY_META.byok_asr.hint}
          />
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <Button onClick={onClose}>取消</Button>
          <Button variant="primary" onClick={save}>
            保存
          </Button>
        </div>
      </div>
    </div>
  );
}

function KeyField({
  name,
  value,
  onChange,
  hint,
}: {
  name: "byok_asr";
  value: string;
  onChange: (v: string) => void;
  hint: string;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div>
      <div className="chamber-label mb-1.5">{`${KEY_META[name].label} · ${name}`}</div>
      <div className="flex gap-1.5">
        <input
          autoFocus
          type={shown ? "text" : "password"}
          className="chamber-field min-w-0 flex-1 px-2.5 py-1.5 font-mono text-[12px]"
          value={value}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => onChange(e.target.value)}
          placeholder="sk-…"
        />
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          className="chamber-label shrink-0 rounded-chamber border border-rule px-2 text-faint hover:text-dim"
          aria-pressed={shown}
        >
          {shown ? "隐藏" : "显示"}
        </button>
      </div>
      <p className="mt-1 text-[12px] leading-5 text-faint">{hint}</p>
    </div>
  );
}
