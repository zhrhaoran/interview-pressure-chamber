# 面试压力测试舱 · 接口文档 V0.1（草案）

> **状态**：草案，待全员评审定稿
> **起草**：前端（ui-mvp）
> **评审**：语音/引擎（voice-asr）、报告（report）
> **修改规则**：定稿后任何人改动本文件必须走 Pull Request，并同步通知全部成员
> **配套文档**：《面试压力测试舱 产品设计 Spec》V1.0（第 4、5 章为本文件的依据）
>
> **修订**：V0.1 初稿 → 补 M9 的 `ShareCardData` 组装链路 → 全文一致性复核（补齐 M3/M4/M7 错误码、修正 M5 示例自相矛盾、标注 8 处待拍板项）

---

## 1. 总体架构与模块职责

本项目为纯前端单页应用，托管于 Qoder Sites（静态），无自建后端。"接口"指三类契约：模块间调用、外部云服务调用、跨模块数据结构。

```
┌──────────┐      ┌────────────────┐      ┌──────────────────┐
│   UI     │ ───► │   面试引擎      │ ───► │  外部云服务        │
│ ui-mvp   │ ◄─── │  voice-asr     │      │  LLM API / ASR   │
└──────────┘      └───────┬────────┘      └──────────────────┘
                          │ ReportData
                          ▼
                  ┌────────────────┐
                  │  报告与分享     │
                  │  report        │
                  └────────────────┘
```

| 模块 | 分支 | 职责 | 提供的接口 | 消费的接口 |
|---|---|---|---|---|
| UI | `feature/ui-mvp` | 页面、交互、状态展示、简历/JD 上传与浏览器端解析 | `parseResumeFile` | 引擎全部接口、M8、M9 |
| 引擎 | `feature/voice-asr` | LLM 编排管线、面试官 Prompt、语音链路 | `extractProfile` `matchJD` `startInterview` `submitAnswer` `finishSession`，加 M6 语音链路 | LLM API、ASR API、TTS（浏览器） |
| 报告 | `feature/report` | 复盘渲染、备战手册导出、分享卡 | `exportHandbook` `renderShareCard` | `ReportData`、`ShareCardData` |

**双模式约定**：所有引擎接口在「演示模式」下走预置剧本（`DEMO_SESSION`），接口签名与返回结构完全一致，实现层内部切换。UI 与报告模块**不感知**当前模式。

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

interface ReportData {
  offerIndex: number;             // 0-100
  radar: Record<Dimension, number>;  // 五维均分 0-5
  turns: QuestionTurn[];          // 全部问答回放
  riskyClaims: RiskyClaim[];      // 注水探测汇总
  jdMatches: JDRequirement[];     // JD 匹配度汇总
  checklist: string[];            // 赛前补强清单
  verdict: string;                // 一句风格化评语（分享卡用）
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
- **输入**：`{ resumeText: string; apiKey: string }`
- **输出**：`ResumeProfile`
- **错误**：`E_API_KEY_MISSING` `E_LLM_TIMEOUT` `E_LLM_BAD_JSON`
- **说明**：LLM 调用，输出必须约束为 ResumeProfile JSON；演示模式返回 `DEMO_SESSION.profile`

### M3 · matchJD —— JD 匹配度预演

- **提供**：引擎 ｜ **调用**：UI
- **输入**：`{ profile: ResumeProfile; jdText: string; apiKey: string }`
- **输出**：`{ requirements: JDRequirement[] }`
- **错误**：`E_API_KEY_MISSING` `E_LLM_TIMEOUT` `E_LLM_BAD_JSON`
- **说明**：JD 拆条 → 逐条在简历中检索证据链（RAG）→ 标记 full / weak / missing；演示模式返回 `DEMO_SESSION.requirements`

### M4 · startInterview —— 开场：生成面试官团与题单

- **提供**：引擎 ｜ **调用**：UI
- **输入**：`{ profile: ResumeProfile; jdMatches: JDRequirement[]; types: InterviewType[]; pressure: PressureLevel; apiKey: string }`
- **输出**：`{ sessionId: string; interviewers: InterviewerPersona[]; firstTurn: QuestionTurn }`
- **错误**：`E_API_KEY_MISSING` `E_LLM_TIMEOUT` `E_LLM_BAD_JSON`
- **说明**：`interviewers` 即面试官画像卡片的数据源，按 `types` 过滤后返回
- **待确认（引擎）**：`pressure` 目前只写了「传进去」，没写它改变什么。演示模式的做法是压缩起始耐心（`intern` 放宽、`hell` 收紧，结果夹在 0-100），实战模式请给同一口径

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

- **错误**：`E_SESSION_EXPIRED`（`sessionId` 不存在，或 `turnId` 不是当前待答的那一轮）`E_API_KEY_MISSING` `E_LLM_TIMEOUT` `E_LLM_BAD_JSON`
- **说明**：
  - 追问深度上限 3 层，到顶后 `shouldFollowUp` 必为 false
  - `shouldFollowUp` 为 true 时，`nextTurn.question` **就是**上一轮的 `followUpQuestion`（可加「追问：」前缀），UI 直接播放即可，不要再拼一遍
  - `patienceDelta` 为负时扣对应面试官的耐心；返回的 `interviewers` 已扣完，UI 不需要自己做减法
  - 语音转写发生在调用前（M6），本接口只收文本
- **待确认（引擎）**：这一场怎么结束。文档目前只写了「3 层到顶」，没写整场终止条件。演示模式的口径是 **`nextTurn` 缺省即结束**（题单问完，或全体面试官耐心归零），UI 据此弹「结束并生成复盘」。实战模式请沿用同一口径，并把 `nextTurn` 标成可选字段

### M6 · 语音链路（引擎内部封装，UI 只感知两个能力开关）

- `ttsSpeak(text)` → Promise<void>：浏览器 SpeechSynthesis；UI 提供「关闭语音」开关
- `transcribeAudio(blob: Blob)` → Promise<{ text: string }>：MediaRecorder 录音 → ASR API；UI 提供「按住说话」按钮与录音失败提示
- **降级约定**：`transcribeAudio` 失败 ≥ 2 次自动关闭「按住说话」按钮，退化为纯文字模式（不得阻塞流程）；`E_MIC_DENIED` 没有重试意义，第一次就直接关
- **演示模式**：`transcribeAudio` 走 `DEMO_SESSION` 的预置台词，签名不变，UI 不感知
- **错误**：`E_ASR_FAIL` `E_MIC_DENIED`
- **待确认（引擎）**：两处归属还没定。
  1. ASR 的密钥从哪进来——第 6 节定了 `byok_asr`，但 `transcribeAudio(blob)` 的签名里没有 `apiKey`，而 M2–M4 都显式传（M5 / M7 的同类缺口见第 6 节第 4 条）。要么补一个入参，要么约定引擎侧提供 `configureAsr({ apiKey })` 之类的初始化入口。
  2. `getUserMedia` + `MediaRecorder` 的录音生命周期归谁。当前 UI 已经把录音封在按钮里、只交出 `Blob`，`transcribeAudio` 保持上面这个签名就能对接；如果引擎想连录音一起接管，需要同步改 UI 的按钮实现。

### M7 · finishSession —— 结束汇总

- **提供**：引擎 ｜ **调用**：UI（转交报告模块消费）
- **输入**：`{ sessionId: string }`
- **输出**：`ReportData`
- **错误**：`E_SESSION_EXPIRED` `E_API_KEY_MISSING` `E_LLM_TIMEOUT` `E_LLM_BAD_JSON`
- **说明**：五维得分逐题加权 → Offer 指数；`checklist` 与 `verdict` 由本接口产出，报告模块只渲染不改写
- **演示模式**：以 `DEMO_SESSION.report` 为底板，但 `turns` / `radar` / `offerIndex` 按**已答轮次实时计算**——答得越少，雷达越接近保底值。写死一份固定报告会让演示当场穿帮

### M8 · exportHandbook —— 备战手册导出

- **提供**：报告 ｜ **调用**：UI
- **输入**：`ReportData`
- **输出**：下载流（.docx）
- **内容**：由 `ReportData` 直接渲染——`riskyClaims` 注水清单 + `jdMatches` 逐条匹配度 + `checklist` 赛前补强清单 + `turns` 逐轮回放
- **过渡实现**：报告模块合入前，UI 先用同一份 `ReportData` 导出 Markdown，保证「带走一份东西」这条路径不断
- **待确认（报告）**：原稿把内容写成「每题理想答案骨架」，但 `ReportData` 里没有这个字段。要么由 M7 在 `checklist` 里给出可抄的答案骨架（改的是 Prompt，不动字段），要么砍掉这一项。定了同步到这里。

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
- **实现约定**：UI 侧暴露 `registerShareCardRenderer(fn)`，报告模块合入后在应用入口挂载 canvas 绘制实现即可，UI 不需要再改。
- **待确认（评审）**：
  1. M9 失败（canvas 被污染、字体未就绪）拿不到 `Blob` 时映射哪个错误码——第 5 节目前没有对应项。建议在 `E_PARSE_FAIL` 之后补一条 `E_RENDER_FAIL`（不可重试，UI 提示「分享卡没生成出来，可以直接截图」）。这是第 5 节错误码表的新增，不动第 2 节，按本文件规则走 PR。
  2. 归属。表上写的是报告模块，但画布上排的是 `ReportData` 已有的三个字段，UI 侧的挂载点已经留好。谁做都行，评审时定一个，别两头等。

---

## 4. 外部云服务接入配置（baseURL / 鉴权 / 请求参数）

> 模块间调用是函数调用，没有 URL；**只有本节的外部云服务才发真正的 HTTP 请求**。本节由引擎（voice-asr）负责实现，前端只按第 5 节的统一错误码消费结果。

### 4.1 大模型 API（OpenAI 兼容协议）

| 配置项 | 值 | 说明 |
|---|---|---|
| baseURL | `https://dashscope.aliyuncs.com/compatible-mode/v1` | 千问兼容模式（默认）；DeepSeek 为 `https://api.deepseek.com/v1`，Moonshot 为 `https://api.moonshot.cn/v1`，用户可在设置页切换 |
| 完整端点 | `POST {baseURL}/chat/completions` | |
| 鉴权 | Header：`Authorization: Bearer {byok_llm}` | 密钥来自 BYOK 约定（见第 6 节），禁止硬编码 |
| 模型 | `qwen-plus`（默认，设置页可改） | |
| 请求体 | `model`、`messages: [{role, content}]`、`temperature`（抽取/评估 0.2，面试官对话 0.7）、`response_format: {type: "json_object"}`、`stream: false` | 引擎的五个 LLM 接口（M2–M5、M7）结构化输出**必须**开启 json_object |
| 响应解析 | `choices[0].message.content` → 按对应接口的 JSON 结构解析 | 解析失败映射 `E_LLM_BAD_JSON` |
| 错误映射 | HTTP 401→`E_API_KEY_MISSING`；429→`E_RATE_LIMIT`；超时(>30s)→`E_LLM_TIMEOUT` | |

`messages` 的 system 模板由引擎的 Prompt 体系维护（见 Spec 第 5 章），M2 抽取、M3 匹配、M4 开场、M5 面试轮次、M7 汇总各用一套模板。

### 4.2 语音识别 ASR API（voice-asr 于 D3–4 验证后定稿）

- 候选方案：阿里云百炼 Paraformer / Fun-ASR（与大赛主办方同生态，有免费额度）
- **待定稿字段**：baseURL、鉴权方式、音频约束（采样率 / 单声道 / 格式）、直传或提交-轮询的任务接口、单次时长上限
- 定稿前 UI 侧契约不变：`transcribeAudio(blob) → { text: string }`，失败按第 5 节错误码处理

### 4.3 TTS

- 浏览器原生 `SpeechSynthesis`：无 baseURL、无鉴权、无网络请求；UI 提供「关闭语音」开关即可

### 4.4 ⚠️ CORS 风险（D3–4 必须验证）

浏览器直连上述 API 可能被 CORS 拦截（静态站点无代理服务器）。验证与降级顺序：

1. 先实测千问兼容模式的浏览器直连可行性
2. 被拦截 → 优先换用支持浏览器直连的服务商或网关
3. 仍不行 → 演示模式保底（评委只看演示模式）；实战模式在作品帖中说明需配合本地代理运行

---

## 5. 统一错误结构与错误码

```ts
interface ApiError { code: ErrorCode; message: string; retryable: boolean }
```

> 引擎抛出的对象只需满足这三项；UI 侧以 `ChamberError` 承接并按 `code` 查表渲染，不解析 `message` 文案。所以 `message` 是给人看的，可以被改写，`code` 不可以。

| 错误码 | 含义 | retryable | UI 表现 |
|---|---|---|---|
| `E_API_KEY_MISSING` | 未配置 BYOK 密钥 | 否 | 弹出密钥设置引导 |
| `E_LLM_TIMEOUT` | 大模型超时 | 是 | 重试按钮 |
| `E_LLM_BAD_JSON` | 输出格式约束失败 | 是 | 引擎侧静默重试 1 次；仍失败则按可重试提示 |
| `E_RATE_LIMIT` | 接口限流 | 是 | 提示稍后再试 |
| `E_ASR_FAIL` | 语音识别失败 | 是 | 提示并建议打字回答；累计 2 次收起录音按钮（见 M6） |
| `E_MIC_DENIED` | 麦克风权限被拒 | 否 | 引导开启权限，退化为文字模式 |
| `E_PARSE_FAIL` | 文档解析失败 | 否 | 提示换格式或直接粘贴文本 |
| `E_SESSION_EXPIRED` | 内存中的会话已失效（刷新过页面，或提交了不属于当前轮的 `turnId`） | 否 | 回到首页重新开始 |

---

## 6. BYOK 密钥与安全约定

1. 用户密钥仅存 `localStorage`（键名 `byok_llm` / `byok_asr`），只在内存中传递给接口参数
2. 任何模块不得将密钥写入 console 日志、错误信息或分享内容
3. 演示模式不读取、不要求任何密钥：UI 在演示模式下不调 `readKey`，传下去的 `apiKey` 恒为空串
4. **待确认（引擎）**：M5 / M7 的入参里没有 `apiKey`，但第 4.1 节要求它们同样走 LLM 结构化输出，实战模式下必须拿到密钥。两种口径评审时定一个：
   - (a) M4 开场后引擎按 `sessionId` 在内存里持有本次密钥，后续接口不再传——签名不变，但引擎要处理「页面刷新后 `sessionId` 还在、密钥已没了」的情况，此时按 `E_SESSION_EXPIRED` 回首页；
   - (b) M5 / M7 补 `apiKey` 入参，与 M2–M4 对齐——签名要改，UI 侧加两行传参。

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

**评审时需拍板的 8 项**（正文里都标了「待确认」，这里只是汇总，免得到了 PR 现找）：

| # | 位置 | 要定什么 | 归属 |
|---|---|---|---|
| 1 | M4 | `pressure` 到底改变什么（演示模式：压缩起始耐心） | 引擎 |
| 2 | M5 | 全场终止条件、`nextTurn` 标为可选 | 引擎 |
| 3 | M6 | ASR 密钥怎么进 `transcribeAudio` | 引擎 |
| 4 | M6 | 录音（`getUserMedia` / `MediaRecorder`）归 UI 还是引擎 | 双方 |
| 5 | M8 | 「理想答案骨架」的字段来源，或砍掉该项 | 报告 |
| 6 | M9 | 渲染失败的错误码（建议新增 `E_RENDER_FAIL`） | 起草人提，全员确认 |
| 7 | M9 | 分享卡画布实现归 UI 还是报告 | 双方 |
| 8 | 第 6 节 | M5 / M7 缺 `apiKey` 入参，二选一 | 引擎 |

这 8 项都没有动第 2 节的数据结构。其中 3、4、8 一旦拍板可能要改 UI 的实现，但都关在 `src/api/` 里，碰不到页面；其余几项只补口径，代码不用动。

- [ ] 引擎（voice-asr）：接口签名与数据结构可实现　签名：______
- [ ] 报告（report）：ReportData / ShareCardData 字段满足渲染需求　签名：______
- [ ] 前端（ui-mvp）：起草人自检通过　签名：______

> 定稿后版本号升级为 V1.0，此后改动一律走 PR。
