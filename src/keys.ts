/**
 * 浏览器本地只保留可选的语音识别兜底密钥。
 * 面试分析与问答统一由服务器接入千问，模型密钥不进入前端。
 */

const ASR_KEY = "byok_asr";

type KeyName = typeof ASR_KEY;

export const KEY_META: Record<KeyName, { label: string; hint: string }> = {
  byok_asr: {
    label: "语音识别兜底密钥",
    hint: "服务器语音识别不可用时才会用到；不填则自动退回打字回答。",
  },
};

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
