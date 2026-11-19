# 面试压力测试舱 · 接口文档 V0.3（实现对齐草案）

> **状态**：草案，待全员评审定稿
> **起草**：前端（ui-mvp）
> **评审**：语音/引擎（voice-asr）、报告（report）
> **修改规则**：定稿后任何人改动本文件必须走 Pull Request，并同步通知全部成员
> **配套文档**：《面试压力测试舱 产品设计 Spec》V1.0（第 4、5 章为本文件的依据）
>
> **修订**：V0.1 初稿 → 补 M9 的 `ShareCardData` 组装链路 → 全文一致性复核（补齐错误码、修正 M5 示例自相矛盾）→ 六处契约缺口定稿：`apiKey` 显式贯穿 M5/M7/`transcribeAudio`，`pressure` 口径、整场终止条件、录音归属写死，新增 `E_RENDER_FAIL`。签名有变，见第 3、6 节

---

## 1. 总体架构与模块职责

前端仍是 React 单页应用，托管于 Qoder Sites（静态）；实战模式的模型调用已统一收口到独立 Python 后端（FastAPI），演示模式仍可纯静态运行。"接口"包括模块间调用、前端与后端 HTTP 接口、跨模块数据结构。

```
┌──────────┐      ┌────────────────────┐      ┌──────────────────┐
│   UI     │ ───► │ 前端 Engine 适配层   │ ───► │ Python 面试后端    │
│ ui-mvp   │ ◄─── │ src/api/engine.ts  │      │ 3 个 Agent + LLM  │
└────┬─────┘      └─────────┬──────────┘      └────────┬─────────┘
     │ ReportData            │ 演示模式直接调用           │
     ▼                       ▼                          ▼
┌────────────────┐   ┌────────────────┐          ┌──────────────┐
│  报告与分享     │   │ DEMO_SESSION   │          │ 千问 / ASR/TTS│
└────────────────┘   └────────────────┘          └──────────────┘
```

| 模块 | 分支 | 职责 | 提供的接口 | 消费的接口 |
|---|---|---|---|---|
| UI | `feature/ui-mvp` | 页面、交互、状态展示、简历/JD 上传与浏览器端解析 | `parseResumeFile` | 引擎全部接口、M8、M9 |
| 引擎 | `feature/voice-asr` | 前端 Engine 适配层、服务器 Agent 编排、提示词与语音链路 | `extractProfile` `matchJD` `startInterview` `submitAnswer` `finishSession`，加 M6 语音链路 | 面试后端 HTTP 接口、ASR API、TTS（浏览器） |
| 报告 | `feature/report` | 复盘渲染、备战手册导出、分享卡 | `exportHandbook` `renderShareCard` | `ReportData`、`ShareCardData` |

**双模式约定**：所有引擎接口在「演示模式」下走预置剧本（`DEMO_SESSION`），接口签名与返回结构完全一致。UI 通过 `getEngine(mode)` 选择演示或实战实现，UI 与报告模块的其他调用代码不变；实战模式不再向浏览器索要模型密钥，统一由后端 `QWEN_API_KEY` 调用千问，服务器密钥缺失时返回 `E_API_KEY_MISSING`，不会自动降级成演示。

---

## 2. 核心数据结构（跨模块契约，TS 风格）

> 三方并行开发的锚点。字段增减必须走 PR。所有接口的输入输出均由这些类型组成。

```ts
/** 维度枚举：五维评估 */
type Dimension = "professional" | "logic" | "pressure" | "honesty" | "communication";

/** 面试类型 */
type InterviewType = "tech" | "hr" | "director";

/** 压力等级 */
type PressureLevel = "intern" | "standard" | "hell";

interface ResumeProfile {
  basics: { name?: string; degree?: string; major?: string; targetRole?: string };
  projects: ProjectItem[];        // 项目/实习经历
  skills: string[];
  riskyClaims: RiskyClaim[];      // 注水探测器标记的量化表述
}

interface ProjectItem {
  title: string;
  period?: string;
  description: string;
  metrics?: string[];             // 量化表述原文，如 "性能提升40%"
}

interface RiskyClaim {
  text: string;                   // 原文
  sourceRef: string;              // 出处（简历第几段/项目名）
  status: "untested" | "verified" | "exposed";  // exposed = 面试中被问穿
}

interface JDRequirement {
  id: string;                     // 如 "req-1"
  text: string;                   // 单条任职要求原文
  match: "full" | "weak" | "missing";   // 引擎检索简历证据链后的结论
  evidence?: string;              // 命中的简历原文片段
}

interface InterviewerPersona {
  id: string;                     // 如 "interviewer-tech"
  type: InterviewType;
  name: string;                   // 化名，如 "张工"
  focus: string;                  // 关注域一句话
  patience: number;               // 0-100 初始耐心值
}

interface QuestionTurn {
  id: string;
  interviewerId: string;
  question: string;
  jdRef?: string;                 // 引用 JD 原文时给出 req-id
  resumeRef?: string;             // 引用简历原文时给出出处
  answer?: string;                // 用户回答（转写文本）
  evaluation?: AnswerEvaluation;
}

interface AnswerEvaluation {
  dimension: Dimension;
  score: 0 | 1 | 2 | 3 | 4 | 5;
  tags: string[];                 // 如 ["正面回应", "缺乏量化", "逻辑跳步", "被问穿"]
  shouldFollowUp: boolean;
  followUpQuestion?: string;      // 追问决策的产物
  patienceDelta: number;          // 对该面试官耐心值的增减（负值为主）
}

interface HandbookItem {
  turnId: string;                 // 对应 QuestionTurn.id
  idealAnswerOutline: string;     // 理想答案骨架
  repairAdvice?: string;          // 风险表述的修补建议
}

interface ReportData {
  offerIndex: number;             // 0-100
  radar: Record<Dimension, number>;  // 五维均分 0-5
  turns: QuestionTurn[];          // 全部问答回放
  riskyClaims: RiskyClaim[];      // 注水探测汇总
  jdMatches: JDRequirement[];     // JD 匹配度汇总
  checklist: string[];            // 赛前补强清单
  verdict: string;                // 一句风格化评语（分享卡用）
  handbookItems?: HandbookItem[]; // M7 可选返回；UI/报告模块可忽略，M8 可选用
}

interface ShareCardData {
  // 不由任何接口返回：UI 从 M7 的 ReportData + M4 的输入 pressure + 当前时间拼装，见第 3 节 M9
  offerIndex: number;
  radar: Record<Dimension, number>;
  verdict: string;
  pressureLevel: PressureLevel;
  dateISO: string;
}
```

---

## 3. 接口清单

### M1 · parseResumeFile —— 简历/JD 本地解析

- **提供**：UI（ui-mvp）｜ **调用**：UI 自身
- **输入**：`File`（pdf / docx / txt / md）
- **输出**：`{ text: string; pages: number }`（docx 无分页概念，`pages` 恒为 1）
- **错误**：`E_PARSE_FAIL`（格式不支持 / 已损坏 / 超过 12MB）
- **说明**：浏览器端解析（pdf.js / mammoth），不经过任何网络；用户也可以直接粘贴文本，那条路径不调用本接口

### M2 · extractProfile —— 简历结构化抽取

- **提供**：引擎 ｜ **调用**：UI
- **输入**：`{ resumeText: string }`
- **输出**：`ResumeProfile`
- **错误**：`E_API_KEY_MISSING` `E_LLM_TIMEOUT` `E_LLM_BAD_JSON`
- **说明**：实战模式由后端 `POST /api/interview/profile` 调用千问抽取，输出约束为 ResumeProfile JSON；演示模式返回 `DEMO_SESSION.profile`

### M3 · matchJD —— JD 匹配度预演

- **提供**：引擎 ｜ **调用**：UI
- **输入**：`{ profile: ResumeProfile; jdText: string }`
- **输出**：`{ requirements: JDRequirement[] }`
- **错误**：`E_API_KEY_MISSING` `E_LLM_TIMEOUT` `E_LLM_BAD_JSON`
- **说明**：后端 JD 拆条 → 逐条在简历中检索证据链（RAG）→ 标记 full / weak / missing；演示模式返回 `DEMO_SESSION.requirements`

### M4 · startInterview —— 开场：生成面试官团与题单

- **提供**：引擎 ｜ **调用**：UI
- **输入**：`{ profile: ResumeProfile; jdMatches: JDRequirement[]; types: InterviewType[]; pressure: PressureLevel }`
- **输出**：`{ sessionId: string; interviewers: InterviewerPersona[]; firstTurn: QuestionTurn }`
- **错误**：`E_API_KEY_MISSING` `E_LLM_TIMEOUT` `E_LLM_BAD_JSON`
- **说明**：三个面试官分别由技术、HR、总监 Agent 扮演，后端按各自人设提示词并行出题；`interviewers` 即画像卡片的数据源，按 `types` 过滤后返回
- **`pressure` 的作用域**（定稿口径，实战模式沿用同一套）：它不改变题目内容，只改变**耐心预算**——
  - 起始耐心 = 画像里的 `patience` ÷ 压力系数（`intern` 0.4 / `standard` 1 / `hell` 1.35），结果夹在 0-100
  - 每轮扣血 = 评估给出的 `patienceDelta` × 同一系数
  - 所以 `hell` 是「起点更薄、掉得更快」，`intern` 是「容错更宽」；两头的效果会叠加

### M5 · submitAnswer —— 逐轮问答（核心接口）

- **提供**：引擎 ｜ **调用**：UI
- **输入**：`{ sessionId: string; turnId: string; answerText: string }`
- **输出**：

```jsonc
{
  "evaluation": { "score": 4, "dimension": "professional", "tags": ["正面回应", "缺乏量化"],
                  "shouldFollowUp": true, "followUpQuestion": "你说性能提升40%，基线是怎么测的？",
                  "patienceDelta": -10 },
  "nextTurn": { "id": "t-05", "interviewerId": "interviewer-tech",
                "question": "追问：你说性能提升40%，基线是怎么测的？", "resumeRef": "项目A·第2段" },
  "interviewers": [ /* 全体当前耐心值，UI 据此渲染耐心条 */ ]
}
```

- **错误**：`E_SESSION_EXPIRED`（`sessionId` 不存在、已结束，或 `turnId` 不是当前待答轮次）`E_API_KEY_MISSING` `E_LLM_TIMEOUT` `E_LLM_BAD_JSON` `E_LLM_REQUEST_FAILED`
- **说明**：
  - 追问深度上限 3 层，到顶后 `shouldFollowUp` 必为 false
  - `shouldFollowUp` 为 true 时，`nextTurn.question` **就是**上一轮的 `followUpQuestion`（可加「追问：」前缀），UI 直接播放即可，不要再拼一遍
  - `patienceDelta` 已按压力系数换算并扣入返回的 `interviewers`，UI 不需要自己计算
  - 语音转写发生在调用前（M6），本接口只收文本；千问密钥只由后端持有，浏览器不接触
  - 引擎内部为每轮保存五维分数，UI 仍只消费主维度 `evaluation`
- **整场终止**（定稿口径）：**`nextTurn` 缺省即结束**，两种触发——题单问完、或全体面试官耐心归零。UI 收到没有 `nextTurn` 的响应就收舱，把「结束并生成复盘」变成主按钮；此外用户随时可以提前调用 M7。引擎不要另外返回「已结束」标志位，`nextTurn` 的有无就是唯一信号。

### M6 · 语音链路（引擎封装，UI 只感知能力开关）

- `ttsSpeak(text)` → Promise<void>：浏览器 SpeechSynthesis；UI 提供「关闭语音」开关，播放失败不阻塞文字流程
- `transcribeAudio(blob: Blob, apiKey: string)` → Promise<{ text: string }>：临时 OSS 上传 → Paraformer ASR 转写；UI 提供「按住说话」按钮与录音失败提示
- **分工**（定稿口径）：`getUserMedia` + `MediaRecorder` 的录音生命周期归 **UI**，交给引擎的只有一个 `Blob`。`transcribeAudio` 的签名因此不含 `MediaStream`，ASR 换服务商也不影响按钮实现
- **降级约定**：`transcribeAudio` 失败 ≥ 2 次自动关闭「按住说话」按钮，退化为纯文字模式（不得阻塞流程）；`E_MIC_DENIED` 没有重试意义，第一次就直接关
- **演示模式**：`transcribeAudio` 走 `DEMO_SESSION` 的预置台词，签名不变，UI 不感知；此时 `apiKey` 传空串且不校验
- **错误**：`E_ASR_FAIL` `E_MIC_DENIED` `E_API_KEY_MISSING` `E_RATE_LIMIT`

### M7 · finishSession —— 结束汇总

- **提供**：引擎 ｜ **调用**：UI（转交报告模块消费）
- **输入**：`{ sessionId: string }`
- **输出**：`ReportData`
- **错误**：`E_SESSION_EXPIRED` `E_API_KEY_MISSING` `E_LLM_TIMEOUT` `E_LLM_BAD_JSON` `E_LLM_REQUEST_FAILED`
- **说明**：每轮保存五维分数，代码计算各维均值；V0.2 五维权重均为 20%，加权得到 0–100 的 Offer 指数。`checklist` 与 `verdict` 由本接口产出，报告模块只渲染不改写；重复调用返回同一份缓存报告
- **可选字段**：`handbookItems` 由实战后端为低分题生成理想答案骨架；报告模块可以忽略，M8 可以选择性消费
- **提前结束**：用户可提前调用 M7；实战模式没有任何已答轮次时返回五维与 Offer 均为 0 的空报告，不调用 LLM
- **演示模式**：以 `DEMO_SESSION.report` 为底板，但 `turns` / `radar` / `offerIndex` 按**已答轮次实时计算**——答得越少，雷达越接近保底值。写死一份固定报告会让演示当场穿帮

### M8 · exportHandbook —— 备战手册导出

- **提供**：报告 ｜ **调用**：UI
- **输入**：`ReportData`
- **输出**：下载流（.docx）
- **内容**：由 `ReportData` 直接渲染——`riskyClaims` 注水清单 + `jdMatches` 逐条匹配度 + `checklist` 赛前补强清单 + `turns` 逐轮回放
- **过渡实现**：已删除。UI 那份 Markdown 导出在报告模块的 `.docx` 合入后没有保留价值，`src/api/handbook.ts` 一并移除，复盘页的手册按钮直接调 `exportHandbook(report)`。
- **答案骨架口径**：M7 在 `checklist` 中给出可执行的补强步骤与答案结构，不新增跨模块字段，报告模块不需要再调用 LLM

### M9 · renderShareCard —— 分享卡渲染

- **提供**：报告 ｜ **调用**：UI
- **输入**：`ShareCardData`
- **输出**：`Blob`（png，1080×1440，canvas 绘制），UI 触发下载
- **⚠️ ShareCardData 的来源（V0.1 漏写，已补）**：没有任何接口直接返回 `ShareCardData`，它由 **UI 拼装**后再调用 M9：

  | 字段 | 来源 |
  |---|---|
  | `offerIndex` `radar` `verdict` | M7 `finishSession` 返回的 `ReportData` |
  | `pressureLevel` | M4 `startInterview` 的**输入**，UI 全程自行保存 |
  | `dateISO` | UI 在生成分享卡那一刻取当前时间 |

  即链路为 `M7 → UI 组装 ShareCardData → M9`。`pressureLevel` 特意**没有**加进 `ReportData`（第 2 节字段不变），所以引擎和报告模块都不需要为它改一行。
- **实现约定**：画布实现归**报告**（`Report独立模块789/m9-share-card`），UI 直接调用 `buildShareCardData(report, pressure, now)` 与 `renderShareCard(data)`。V0.2 约定的 `registerShareCardRenderer(fn)` 挂载点已随 UI 的过渡版一起删除——报告模块合入后不需要再挂，UI 也不再维护第二份画布。
- **过渡实现**：已删除。UI 那份 `drawShareCard` 只画四个字段、没有压力配色和雷达展开动效，报告模块的静图与 APNG 版取代了它。
- **错误**：`E_RENDER_FAIL`（见第 5 节，取不到 `Blob` 时抛；不可重试的浏览器环境问题也走这一码，UI 提示里带上「可以直接截图」）
- **归属已定（原评审待确认项）**：报告模块。定稿依据是模块负责人的实现优先，避免两头各留一份画布、晒出去的图和报告对不上。

---

## 4. 外部云服务接入配置（baseURL / 鉴权 / 请求参数）

> 模块间调用是函数调用，没有 URL；**只有本节的外部云服务才发真正的 HTTP 请求**。本节由引擎（voice-asr）负责实现，前端只按第 5 节的统一错误码消费结果。

### 4.1 大模型 API（OpenAI 兼容协议）

| 配置项 | 值 | 说明 |
|---|---|---|
| baseURL | `https://maas.qianwenaiapi.com/compatible-mode/v1` | 后端 `.env` 的 `QWEN_BASE_URL`，可替换为任意 OpenAI 兼容网关 |
| 完整端点 | `POST {baseURL}/chat/completions` | 由 Python 后端调用，浏览器不直连 |
| 鉴权 | Header：`Authorization: Bearer ${QWEN_API_KEY}` | 密钥只存在服务器环境变量，禁止硬编码或下发前端 |
| 模型 | `qwen3.8-flash` | 后端 `.env` 的 `QWEN_MODEL`，统一负责 M2–M5、M7 |
| 请求体 | `model`、`messages`、`temperature`（抽取/评估 0.2，面试官出题 0.7）、`response_format: {type: "json_object"}`、`enable_thinking: false`、`stream: false` | 结构化接口必须开启 json_object；网关不支持时自动去掉可选字段重试 |
| 响应解析 | `choices[0].message.content` → 按对应接口的 JSON 结构校验 | 解析或校验失败自动重试一次，仍失败映射 `E_LLM_BAD_JSON` |
| 错误映射 | HTTP 401→`E_API_KEY_MISSING`；429→`E_RATE_LIMIT`；超时(>90s)→`E_LLM_TIMEOUT` | |

`messages` 的 system 模板由引擎的 Prompt 体系维护（见 Spec 第 5 章），M2 抽取、M3 匹配、M4 开场、M5 面试轮次、M7 汇总各用一套模板。

### 4.2 语音识别 ASR API

- 默认链路：`POST /api/speech/stt` → 服务器本地 SenseVoiceSmall ONNX，无需浏览器密钥
- 备用链路：本地后端不可用时才使用 Paraformer V0.2；baseURL：`https://dashscope.aliyuncs.com/api/v1`；鉴权：`Authorization: Bearer {byok_asr}`
- 录音：优先 `audio/webm;codecs=opus`，按浏览器能力回退到 WebM / MP4 / Ogg；Paraformer V2 支持任意采样率，但浏览器实际编码变种仍须实测
- **步骤 1**：`GET {baseUrl}/uploads?action=getPolicy&model=paraformer-v2` 获取临时上传凭证，再将 Blob 以 multipart/form-data 上传至 `data.upload_host`，得到 `oss://{key}`。临时文件仅用于本次识别，不在引擎中持久化
- **步骤 2**：`POST {baseUrl}/services/audio/asr/transcription`，Header 必须包含 `X-DashScope-Async: enable` 与 `X-DashScope-OssResourceResolve: enable`，Body 的 `input.file_urls` 传入临时 OSS URL
- **步骤 3**：`POST {baseUrl}/tasks/{task_id}` 轮询任务，成功后读取 `transcription_url`，合并 `transcripts[].text`
- 默认单次请求超时 30 秒、完整转写超时 120 秒、轮询间隔 1 秒；401→`E_API_KEY_MISSING`，429→`E_RATE_LIMIT`，其他失败→`E_ASR_FAIL`
- 上传临时 URL 官方限定 48 小时且上传凭证接口有限流，比赛版可用，生产环境应更换为稳定对象存储
- UI 契约保持 `transcribeAudio(blob) → { text: string }`；CORS 与真实密钥链路仍需在 Qoder Sites 公网环境实测，未实测前不得宣称实战语音已验收

### 4.3 TTS

念题有两条实现，按模式分流，UI 侧只认 `src/api/voice.ts` 注入给引擎门面的那一个 `speaker`：

- **演示模式**：浏览器原生 `SpeechSynthesis`，无 baseURL、无鉴权、**无网络请求**——这是「零密钥零网络可复现」的一部分，不允许改成走服务器。
- **实战模式**：`POST /api/speech/tts`（`{ text }` → `audio/wav`），服务器本地跑 sherpa-onnx + Kokoro v1.1-zh，音色与语速由 `TTS_SID` / `TTS_SPEED` 配置。
- **降级**：后端合成失败一次（模型未加载、端口不通、自动播放被拦）就认定本场不可用，整场改回浏览器合成，不逐轮重试；这条降级在 UI 适配层内部消化，不弹 NoticeBar。
- UI 提供「关闭语音」开关；实战模式下即使这台浏览器没有 `SpeechSynthesis` 也不置灰。

> 待确认：本节 V0.1 只写了浏览器一条路，是后端合入后补的。引擎（M6）与报告请确认口径——尤其「后端 TTS 失败要不要报给用户」和下面第 5 节那两个码。

### 4.4 CORS 与跨域（已由后端解决）

浏览器不再直连千问或云端 ASR。开发环境由 Vite 代理 `/api` 到 `127.0.0.1:8000`；生产环境把前端 `VITE_VOICE_API_BASE` 指向公网 HTTPS 后端，并在后端 `CORS_ORIGINS` 中加入 Qoder Sites 域名。演示模式不依赖后端，仍可按静态站点独立运行。

---

## 5. 统一错误结构与错误码

```ts
interface ApiError { code: ErrorCode; message: string; retryable: boolean }
```

> 引擎抛出的对象只需满足这三项；UI 侧以 `ChamberError` 承接并按 `code` 查表渲染，不解析 `message` 文案。所以 `message` 是给人看的，可以被改写，`code` 不可以。

| 错误码 | 含义 | retryable | UI 表现 |
|---|---|---|---|
| `E_API_KEY_MISSING` | 服务器未配置千问密钥，或密钥无效 | 否 | 提示检查后端 `QWEN_API_KEY`，修复后手动重试 |
| `E_LLM_TIMEOUT` | 大模型或面试后端超时 | 是 | 重试按钮 |
| `E_LLM_BAD_JSON` | 输出格式约束失败 | 是 | 后端静默重试 1 次；仍失败则按可重试提示 |
| `E_LLM_REQUEST_FAILED` | 后端无法连接千问，或千问返回非限流 HTTP 错误 | 视状态码 | 检查后端网络与服务状态；5xx 可重试 |
| `E_RATE_LIMIT` | 接口限流 | 是 | 提示稍后再试 |
| `E_ASR_FAIL` | 语音识别失败 | 是 | 提示并建议打字回答；累计 2 次收起录音按钮（见 M6） |
| `E_MIC_DENIED` | 麦克风权限被拒 | 否 | 引导开启权限，退化为文字模式 |
| `E_PARSE_FAIL` | 文档解析失败 | 否 | 提示换格式或直接粘贴文本 |
| `E_RENDER_FAIL` | 分享卡画不出来（字体未就绪 / 取不到 `Blob`） | 是 | 提示可重试，并说明可以直接截图 |
| `E_SESSION_EXPIRED` | 后端内存会话不存在、已结束，或提交了不属于当前轮的 `turnId` | 否 | 回到首页重新开始 |
| `E_SESSION_NOT_READY` | 会话尚不满足操作条件（空回答或未选择面试类型） | 否 | 按提示补齐当前步骤 |

> **待确认**：后端 `server/app/speech.py` 已经在抛 `E_TTS_FAIL`（400/502）和 `E_VOICE_MODEL_UNAVAILABLE`（503），这两个码不在上表里，UI 的 `ErrorCode` 联合类型也没有，落到默认分支会被显示成「模型响应超时」。本表属于第 5 节契约，加行要走 PR，所以先记在这里，不由 UI 单方面补。当前 UI 的处理是：念题失败内部降级（见 4.3），不投给 NoticeBar，因此暂时不需要新码；一旦要把「后端语音模型没加载」告诉用户，就得先定这两个码。

---

## 6. 密钥与安全约定（V0.3 收口）

1. 千问密钥只配置在服务器 `.env` 的 `QWEN_API_KEY` 中，不进入浏览器、前端构建产物或代码仓库
2. 实战模式的 M2/M3/M4/M5/M7 由前端调用后端 `/api/interview/*`，后端持有密钥并完成所有模型调用
3. 任何模块不得将密钥写入 console 日志、错误信息或分享内容
4. 演示模式不读取、不要求任何密钥，仍可在无后端时纯静态运行
5. 浏览器 `localStorage` 只保留可选的 `byok_asr`，用于服务器语音识别不可用时的本地直连兜底；面试模型密钥已从浏览器移除
6. 后端缺少密钥时返回 `E_API_KEY_MISSING`，前端提示检查服务器配置，不再弹出浏览器密钥设置

---

## 7. 里程碑对照

| 时间 | 接口文档相关动作 |
|---|---|
| D1–2 | 本文件评审定稿（三人在 PR 中确认） |
| D3–4 | M6 语音链路验证结果回填降级约定 |
| D5–9 | 各模块按本文档开发；引擎先出 mock 返回，UI 不等实现 |
| D12 | 演示模式剧本与 `DEMO_SESSION` 数据结构对齐 |
| D13 | 联调：以本文档为验收依据 |

---

## 8. 评审确认

**评审时需拍板的 4 项**：

| # | 位置 | 要定什么 | 归属 |
|---|---|---|---|
| 1 | M8 | 「理想答案骨架」的字段来源，或砍掉该项 | 报告 |
| 2 | M6 | 语音识别两套实现并存：`src/api/voice.ts` 的 `MicRecorder` + `transcribeAudio` + 自己的 `VoiceHealthTracker` 是**当前唯一跑得通的**；引擎门面里同名的 `createAudioRecorder` / `transcribeAudio` 因为没人注入 `asrProvider`，实战模式直接抛「尚未配置语音识别服务」。UI 那份要不要删、引擎那份什么时候接管，得定一个 | 引擎 |
| 3 | 4.3 / 5 | 后端 TTS 的 `E_TTS_FAIL`、`E_VOICE_MODEL_UNAVAILABLE` 要不要进第 5 节的错误码表；进去就意味着念题失败要让用户看见，而不是内部降级 | 引擎 + UI |
| 4 | 2 / M5 | 舱内可见状态：后端留着 `follow_up_depth`、题目 `queue`、是否 `_fallback_question` 兜底，三个都不在第 2 节，UI 因此显示不了「第几层追问 / 后面排着谁 / 这题是模板兜底的」 | 引擎 |

第 2 节 M9 那条「分享卡画布归 UI 还是报告」已经定了：归报告，UI 的过渡版连同 `registerShareCardRenderer` 挂载点一起删掉，理由见 M9 一节。

其余原先标「待确认」的六项——`pressure` 的作用域、整场终止条件、ASR 密钥入口、录音生命周期归属、M5/M7 的 `apiKey`、M9 的错误码——已按第 3、5、6 节写定的口径直接定稿，都不动第 2 节的数据结构。UI 侧代码已按这套实现，如果评审时要翻案，改动都关在 `src/api/` 里，碰不到页面。

- [ ] 引擎（voice-asr）：接口签名与数据结构可实现　签名：______
- [ ] 报告（report）：ReportData / ShareCardData 字段满足渲染需求　签名：______
- [ ] 前端（ui-mvp）：起草人自检通过　签名：______

> 定稿后版本号升级为 V1.0，此后改动一律走 PR。

---

## 9. 独立语音与面试后端（新增）

Python/FastAPI 后端同时承载语音陪练链路和实战面试链路；演示模式仍走预置剧本，不依赖后端。

```text
语音陪练：浏览器录音
  → POST /api/speech/stt   SenseVoiceSmall（本地 ONNX）
  → POST /api/chat         千问 OpenAI 兼容接口
  → POST /api/speech/tts   Kokoro v1.1-zh（本地 ONNX）
  → 浏览器播放 WAV

实战面试：前端 Engine 适配层
  → POST /api/interview/profile  简历结构化抽取
  → POST /api/interview/jd       JD 拆条与证据匹配
  → POST /api/interview/start    三个面试官 Agent 并行出题
  → POST /api/interview/answer   当前 Agent 评估、追问、切换下一位
  → POST /api/interview/finish   五维均值、Offer 指数与复盘
```

| 接口 | 输入 | 输出 |
|---|---|---|
| `GET /api/health` | 无 | ASR / LLM / TTS 各自就绪状态 |
| `POST /api/speech/stt` | multipart `audio` | `{ text: string }` |
| `POST /api/chat` | `{ text, sessionId? }` | `{ sessionId, reply }` |
| `POST /api/speech/tts` | `{ text }` | `audio/wav` |
| `DELETE /api/chat/{sessionId}` | 无 | `{ ok: true }` |
| `POST /api/interview/profile` | `{ resumeText }` | `ResumeProfile` |
| `POST /api/interview/jd` | `{ profile, jdText }` | `{ requirements: JDRequirement[] }` |
| `POST /api/interview/start` | `{ profile, jdMatches, types, pressure }` | `{ sessionId, interviewers, firstTurn }` |
| `POST /api/interview/answer` | `{ sessionId, turnId, answerText }` | `{ evaluation, nextTurn?, interviewers }` |
| `POST /api/interview/finish` | `{ sessionId }` | `ReportData` |
| `DELETE /api/interview/{sessionId}` | 无 | `{ ok: true }` |

三个面试官 Agent：

| Agent | 类型 | 人设与提问重点 |
|---|---|---|
| 张工 | 技术面 | 冷峻、精确，追数字基线、样本量、方案取舍和故障处理 |
| 李姐 | HR 面 | 温和但逐句核对 ownership、STAR、协作冲突、动机与稳定性 |
| 王总监 | 总监面 | 追问业务价值、资源约束、长期规划和关键决策取舍 |

### 9.1 面试会话契约

- 所有面试的请求与响应均使用 **camelCase**，字段与第 2 节一致。
- `sessionId` 由后端内存维护，不写数据库；后端重启后旧 `sessionId` 返回 `E_SESSION_EXPIRED`。
- 每个会话有独立锁，同一轮只能提交一次回答；重复提交、已结束或 `turnId` 不匹配均返回 `E_SESSION_EXPIRED`。
- `answer` 请求里的 `answerText` 最长 12000 字符；空回答返回 `E_SESSION_NOT_READY`。
- `nextTurn` 缺省是唯一的结束信号；题单问完或全体面试官耐心归零时不再返回。
- `evaluation.patienceDelta` 已经按压力系数换算并扣入返回的 `interviewers`；前端不重复计算。
- 追问深度上限 3 层。达到上限后即使模型仍给出追问，后端也会强制 `shouldFollowUp=false`。
- `finish` 结果会缓存在会话中；重复调用返回同一份报告。没有任何已答轮次时返回五维和 Offer 均为 0 的空报告，不调用模型。
- `DELETE /api/interview/{sessionId}` 可以提前释放后端会话；释放后再提交返回 `E_SESSION_EXPIRED`。

### 9.2 Agent 编排与降级契约

- 三个 Agent 分别拥有独立的 system prompt；每个 Agent 只负责自己被分配的维度，但评估时仍需给出五维分数。
- 用户可以选择部分面试类型；被选中的每个 Agent 至少贡献一道核心题。
- 题单总数 5–8 道，五个维度各至少一道核心题；额外题只允许针对 `untested` 风险表述或 `weak`/`missing` JD。
- 维度优先分配：技术面负责 `professional`/`logic`，HR 负责 `honesty`/`communication`，总监负责 `pressure`，不足时回落到其他已选 Agent。
- 只有一个面试类型时，该 Agent 会覆盖全部五个维度。
- 某个 Agent 的出题调用超时或 JSON 失败时，后端为该 Agent 负责的维度生成兜底题；全部 Agent 都失败时才返回 `E_LLM_REQUEST_FAILED`，`E_API_KEY_MISSING` 与 `E_RATE_LIMIT` 不降级、直接上报。
- 回答评估、追问和 `riskyClaimUpdates` 由当前轮 Agent 完成；追问时保持当前 Agent 和当前主维度，不追问时才从题单切换到下一位。

### 9.3 模型调用与数据契约

- 结构化输出统一要求 `response_format: {type: "json_object"}`；校验失败自动重试 1 次，仍失败返回 `E_LLM_BAD_JSON`。
- 面试与语音对话统一设置 `enable_thinking: false`；网关不支持时自动去掉该参数重试，避免 reasoning 内容拖慢响应。
- 后端单次千问请求超时 90 秒；前端面试请求使用 `AbortController`，超时 180 秒后映射 `E_LLM_TIMEOUT`。
- 简历抽取会过滤掉不在原文中的 `metrics` 和 `riskyClaims.text`；JD 证据必须逐字命中简历候选片段，否则降级为 `missing`。
- `finish` 返回的 `handbookItems` 是可选字段；报告页可以不展示，M8 可以选择性消费。

### 9.4 部署与安全约束

- 开发环境由 Vite 将 `/api` 代理到 `http://127.0.0.1:8000`；生产环境通过 `VITE_VOICE_API_BASE` 指向公网后端。
- 千问密钥只配置在后端 `QWEN_API_KEY` 环境变量中，不进入浏览器、不进入代码仓库。
- 生产环境必须在后端 `CORS_ORIGINS` 中加入 Qoder Sites 域名。
- `sense-voice` 与 `kokoro` 模型均使用 sherpa-onnx int8 版本，模型目录由 `.gitignore` 排除。
- 语音链路是非流式的：浏览器录完整段话后才进入 STT，TTS 也等待完整文本生成后再返回 WAV。
- 当前面试接口尚未内置鉴权和限流；公网部署前应通过反向代理增加访问控制、请求频率限制和配额保护。
