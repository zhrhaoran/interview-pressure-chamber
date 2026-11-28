# 面试压力测试舱 · AI Interview Pressure Chamber

> 一个模拟真实高压面试的 AI 面试舱：语音问答、压力追问、结构化复盘报告。
> 三人小队以「接口契约 + 特性分支协作」方式开发，React 18 + TypeScript + FastAPI + 千问 LLM + sherpa-onnx 本地语音。

## 这是什么

「面试压力测试舱」把一场压力面试搬进浏览器：

- 你提交**岗位 JD**（.docx / .pdf / 粘贴文本），舱体据此生成题单；
- 开舱后由**语音链路**驱动面试：ASR 实时转写你的回答 → 压力面 Agent 生成追问与质疑 → TTS 播报；
- 全部回答结束后进入**复盘页**：逐题评分、能力雷达图、通用建议、面试手册与分享卡片。

实战模式下，模型调用统一收口到独立 Python 后端（3 个面试 Agent + 千问 LLM）；演示模式则可纯静态运行，无需任何密钥。

## 功能特性

- **双模式运行**：实战模式（后端 LLM 接管）与演示模式（内置 DEMO 数据，纯前端可跑）
- **岗位与简历解析**：mammoth 解析 .docx、pdfjs-dist 解析 PDF，抽取关键信息生成面试题单
- **语音面试链路**：本地 ASR/TTS 模型（sherpa-onnx），服务器语音不可用时自动退回浏览器 BYOK 语音识别，再退回打字回答
- **压力面试风格**：追问、质疑、打断，压力口径与整场终止条件在接口契约中显式定义
- **复盘报告**：逐题评分 → 雷达图汇总（口径已修正并标注）→ 通用建议 → M8 面试手册 → M9 分享卡片

## 架构

```
┌──────────┐      ┌────────────────────┐      ┌──────────────────┐
│   UI     │ ───► │ 前端 Engine 适配层   │ ───► │ Python 面试后端    │
│ ui-mvp   │ ◄─── │ src/api/engine.ts  │      │ 3 个 Agent + LLM  │
└──────────┘      └────────────────────┘      └──────────────────┘
        │ ReportData                                    │
        ▼                                               ▼
┌────────────────┐                              ┌──────────────┐
│  报告与分享     │                              │ 千问 / ASR/TTS│
└────────────────┘                              └──────────────┘
```

| 模块 | 特性分支 | 职责 |
|---|---|---|
| ui-mvp | `feature/ui-mvp` | React 单页应用、舱体 UI 与状态编排 |
| voice-asr | `feature/voice-asr` | 语音识别 / 合成链路与语音兜底策略 |
| report | `feature/report` | 复盘报告、雷达图、手册与分享卡 |

模块间数据结构、HTTP 接口与错误码全部定义在 [docs/interface.md](docs/interface.md)（V0.3 接口契约），契约改动必须走 Pull Request 并通知全部成员——本项目的协作方式本身就是按小型团队工程化流程跑的。

## 快速开始

**前端**（Node 18+）：

```bash
npm install
npm run dev        # 启动 Vite 开发服务器
```

**后端**（Python 3.12+）：

```bash
cd server
pip install -r requirements.txt
python scripts/download_models.py   # 可选：下载本地 ASR/TTS 模型
cp .env.example .env                # 填入 QWEN_API_KEY（千问 OpenAI 兼容接口）
```

**一键启动**（前端仓库根目录，调用后端 uvicorn）：

```bash
npm run api         # 后端 http://127.0.0.1:8000
npm run api:reload  # 开发模式（热重载）
```

**测试**：

```bash
npm run test        # vitest 前端测试
npm run typecheck   # TypeScript 类型检查
cd server && pytest # 后端 pytest
```

> 密钥只放在服务端 `server/.env`，模型密钥不进入前端；浏览器本地仅保留可选的 BYOK 语音识别兜底密钥（见 `src/keys.ts`）。

## 项目结构

```
├── src/                  # React 前端（screens / components / engine / api / contracts）
├── server/
│   ├── app/              # FastAPI 后端（main / interview_agents / llm / speech / config）
│   ├── scripts/          # 本地模型下载脚本
│   └── tests/            # pytest 测试
├── docs/
│   ├── interface.md      # V0.3 接口契约（模块职责、HTTP 接口、错误码、修订流程）
│   └── 验证用例.md
└── Report独立模块789/     # 报告模块独立演示（m7-report / m8-handbook / m9-share-card）
```

## 团队与贡献

本项目由 3 名成员协作完成（分支协作 + Gitee PR 流程），提交记录见 git history：

- **happyericsix** · **Zhang** · **xlio**

## License

[MIT](LICENSE)
