import { useEffect, useRef, useState } from "react";
import { KEY_META, readKey, writeKey } from "../keys";
import { PROVIDERS, readSettings, writeSettings } from "../settings";
import { Button } from "./ui";

/** BYOK：密钥只落这台浏览器的 localStorage，界面上永不回显完整值。 */
export function KeySettings({ onClose }: { onClose: () => void }) {
  const [providerId, setProviderId] = useState(() => readSettings().providerId);
  const [baseURL, setBaseURL] = useState(() => readSettings().baseURL);
  const [model, setModel] = useState(() => readSettings().model);
  const [llm, setLlm] = useState(() => readKey("byok_llm"));
  const [asr, setAsr] = useState(() => readKey("byok_asr"));
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => {
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const pickProvider = (id: string) => {
    setProviderId(id);
    const preset = PROVIDERS.find((p) => p.id === id);
    if (preset && id !== "custom") {
      setBaseURL(preset.baseURL);
      setModel(preset.model);
    }
  };

  const save = () => {
    writeSettings({ providerId, baseURL, model });
    writeKey("byok_llm", llm);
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
        aria-label="接入设置"
        className="chamber-panel riveted w-full max-w-[560px] bg-panel p-5"
      >
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-[15px] font-bold">接入设置</h2>
          <button
            type="button"
            onClick={onClose}
            className="chamber-label text-faint hover:text-ink"
          >
            关闭
          </button>
        </div>

        <p className="mt-2 text-[13px] leading-6 text-dim">
          实战模式用自己的密钥直连模型服务，密钥只写进这台浏览器的 localStorage，
          不会上传到任何服务器，也不会出现在日志或分享内容里。演示模式不读取、也不要求密钥。
        </p>

        <div className="mt-5 space-y-4">
          <Field label="服务方">
            <div className="flex flex-wrap gap-1.5">
              {PROVIDERS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => pickProvider(p.id)}
                  aria-pressed={p.id === providerId}
                  className={`rounded-chamber border px-2.5 py-1 text-[12px] transition-colors ${
                    p.id === providerId
                      ? "border-signal bg-signal/12 text-signal"
                      : "border-rule text-faint hover:border-rule-bright hover:text-dim"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </Field>

          <Field label="baseURL">
            <input
              ref={first}
              className="chamber-field w-full px-2.5 py-1.5 font-mono text-[12px]"
              value={baseURL}
              spellCheck={false}
              onChange={(e) => setBaseURL(e.target.value)}
              placeholder="https://…/v1"
            />
          </Field>

          <Field label="模型">
            <input
              className="chamber-field w-full px-2.5 py-1.5 font-mono text-[12px]"
              value={model}
              spellCheck={false}
              onChange={(e) => setModel(e.target.value)}
              placeholder="qwen-plus"
            />
          </Field>

          <KeyField
            name="byok_llm"
            value={llm}
            onChange={setLlm}
            hint="静态站点直连可能被 CORS 拦截，这是 D3–4 要验证的点。"
          />
          <KeyField name="byok_asr" value={asr} onChange={setAsr} hint={KEY_META.byok_asr.hint} />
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

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="chamber-label mb-1.5">{label}</div>
      {children}
    </div>
  );
}

function KeyField({
  name,
  value,
  onChange,
  hint,
}: {
  name: "byok_llm" | "byok_asr";
  value: string;
  onChange: (v: string) => void;
  hint: string;
}) {
  const [shown, setShown] = useState(false);
  return (
    <Field label={`${KEY_META[name].label} · ${name}`}>
      <div className="flex gap-1.5">
        <input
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
    </Field>
  );
}
