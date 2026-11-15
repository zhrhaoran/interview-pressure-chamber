/**
 * BYOK 密钥，接口文档第 6 节。
 * 只进 localStorage，只在参数里传递，不写日志、不进错误信息、不进分享内容。
 */

const LLM_KEY = "byok_llm";
const ASR_KEY = "byok_asr";

type KeyName = typeof LLM_KEY | typeof ASR_KEY;

export const KEY_META: Record<KeyName, { label: string; hint: string }> = {
  byok_llm: {
    label: "大模型密钥",
    hint: "OpenAI 兼容协议，直接存在这台浏览器的 localStorage 里，不会上传到任何地方。",
  },
  byok_asr: {
    label: "语音识别密钥",
    hint: "不填则录音功能保持关闭，回答改用打字。",
  },
};

export const KEY_NAMES = [LLM_KEY, ASR_KEY] as const;

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readKey(name: KeyName): string {
  return storage()?.getItem(name) ?? "";
}

export function writeKey(name: KeyName, value: string): void {
  const trimmed = value.trim();
  const store = storage();
  if (!store) return;
  if (trimmed) store.setItem(name, trimmed);
  else store.removeItem(name);
}

export function hasLlmKey(): boolean {
  return readKey(LLM_KEY).length > 0;
}
