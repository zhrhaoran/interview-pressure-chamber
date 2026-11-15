/** 外部云服务的接入配置，对应接口文档第 4.1 节。密钥本身在 keys.ts。 */

export interface Provider {
  id: string;
  label: string;
  baseURL: string;
  model: string;
}

export const PROVIDERS: Provider[] = [
  {
    id: "dashscope",
    label: "阿里云百炼 · 千问",
    baseURL: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    model: "qwen-plus",
  },
  { id: "deepseek", label: "DeepSeek", baseURL: "https://api.deepseek.com/v1", model: "deepseek-chat" },
  { id: "moonshot", label: "Moonshot", baseURL: "https://api.moonshot.cn/v1", model: "moonshot-v1-8k" },
  { id: "custom", label: "自定义 OpenAI 兼容网关", baseURL: "", model: "" },
];

const PROVIDER_KEY = "chamber_provider";
const BASE_URL_KEY = "chamber_base_url";
const MODEL_KEY = "chamber_model";

const DEFAULTS = {
  providerId: "dashscope",
  baseURL: PROVIDERS[0].baseURL,
  model: PROVIDERS[0].model,
};

export interface RuntimeSettings {
  providerId: string;
  baseURL: string;
  model: string;
}

export function readSettings(): RuntimeSettings {
  if (typeof localStorage === "undefined") return DEFAULTS;
  const providerId = localStorage.getItem(PROVIDER_KEY) ?? DEFAULTS.providerId;
  const preset = PROVIDERS.find((p) => p.id === providerId);
  return {
    providerId,
    baseURL: localStorage.getItem(BASE_URL_KEY) ?? preset?.baseURL ?? DEFAULTS.baseURL,
    model: localStorage.getItem(MODEL_KEY) ?? preset?.model ?? DEFAULTS.model,
  };
}

export function writeSettings(next: RuntimeSettings): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(PROVIDER_KEY, next.providerId);
  localStorage.setItem(BASE_URL_KEY, next.baseURL.trim());
  localStorage.setItem(MODEL_KEY, next.model.trim());
}
