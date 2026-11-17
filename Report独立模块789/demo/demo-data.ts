import type { ReportData } from "../../src/types";

export const DEMO_REPORT: ReportData = {
  offerIndex: 64,
  radar: {
    professional: 3.2,
    logic: 3.6,
    pressure: 2.8,
    honesty: 3.4,
    communication: 3.7,
  },
  verdict: "项目表达有基本结构，但关键指标缺少证据链；遇到连续追问时，回答容易停留在概念层。",
  riskyClaims: [
    {
      text: "独立负责高并发活动系统，支撑 10 万用户访问",
      sourceRef: "简历 · 校园活动平台项目 · 第 2 条",
      status: "exposed",
    },
    {
      text: "通过缓存优化将接口响应时间降低 40%",
      sourceRef: "简历 · 校园活动平台项目 · 第 3 条",
      status: "verified",
    },
    {
      text: "熟悉分布式系统与微服务治理",
      sourceRef: "简历 · 专业技能 · 第 4 条",
      status: "untested",
    },
  ],
  jdMatches: [
    {
      id: "JD-01",
      text: "熟悉 React 与 TypeScript，能够独立完成复杂交互页面。",
      match: "full",
      evidence: "项目回放中说明了组件拆分、状态流转和类型约束，并给出了具体页面。",
    },
    {
      id: "JD-02",
      text: "理解常见性能优化手段，并能用数据说明优化效果。",
      match: "weak",
      evidence: "能说出缓存和懒加载，但压测条件、样本量和前后指标仍不完整。",
    },
    {
      id: "JD-03",
      text: "具备服务治理、熔断限流和分布式链路追踪经验。",
      match: "missing",
      evidence: "这场回答没有给出实际使用场景或故障处理证据。",
    },
    {
      id: "JD-04",
      text: "能够清楚同步方案、风险与复盘结论。",
      match: "full",
      evidence: "回答采用背景、行动、结果的结构，能主动承认未参与的部分。",
    },
  ],
  checklist: [
    "把“10 万用户”拆成注册用户、日活、峰值在线和峰值 QPS，只保留自己能提供证据的数字。",
    "为缓存优化补一张前后对照表：测试环境、数据量、并发数、P50/P95 延迟和缓存命中率。",
    "准备一次缓存失效经历，按发现现象、定位原因、修复方案和后续预防四步讲清楚。",
    "删掉不能展开的“熟悉微服务治理”，或补一个亲手操作过的限流、熔断或链路追踪案例。",
    "用 60 秒重新练项目介绍：先讲业务问题，再讲本人动作，最后讲可核验结果。",
  ],
  handbookItems: [
    {
      turnId: "demo-q1",
      idealAnswerOutline:
        "先说口径：10 万是活动期间的累计访问，不是同时在线或峰值 QPS；再讲自己负责的部分：前端活动页和报名流程；最后给可核验的过程：压测时间、并发数、P95 和统计方式。",
      repairAdvice:
        "把简历里的“支撑 10 万用户”改成“参与活动页开发，活动期累计访问约 10 万”，不要让它听起来像后端并发能力。",
    },
    {
      turnId: "demo-q2",
      idealAnswerOutline:
        "按背景、动作、结果讲：同一测试环境、200 并发、重复三轮；改动是热点详情加 Redis 和随机过期；结果写清 P95 从 480ms 降到 288ms，并补缓存命中率。",
      repairAdvice:
        "补上缓存命中率和数据量，否则 40% 的提升无法排除“缓存把数据库挡掉了”这一解释。",
    },
  ],
  turns: [
    {
      id: "demo-q1",
      interviewerId: "interviewer-tech",
      question: "你说活动系统支撑了 10 万用户。这里的 10 万具体是什么口径？峰值 QPS 是多少？",
      jdRef: "JD-02",
      resumeRef: "校园活动平台项目 · 第 2 条",
      answer: "10 万是活动期间的累计访问量，不是同时在线。我主要负责前端，后端峰值 QPS 没有亲自测过，之前把几个数字混在一起写了。",
      evaluation: {
        dimension: "honesty",
        score: 3,
        tags: ["主动纠正", "指标口径不清"],
        shouldFollowUp: true,
        followUpQuestion: "如果让你重新补一次压测，你会怎样设计指标和实验？",
        patienceDelta: -1,
      },
    },
    {
      id: "demo-q2",
      interviewerId: "interviewer-tech",
      question: "接口响应时间降低 40% 是怎样测出来的？优化前后分别是多少？",
      jdRef: "JD-02",
      resumeRef: "校园活动平台项目 · 第 3 条",
      answer: "在同一测试环境用 200 个并发请求重复三轮，P95 从 480ms 降到 288ms。主要改动是热点活动详情加 Redis 缓存，并给缓存设置了随机过期时间。",
      evaluation: {
        dimension: "professional",
        score: 4,
        tags: ["数据完整", "能解释方案"],
        shouldFollowUp: true,
        followUpQuestion: "缓存突然失效时，怎样避免请求同时打到数据库？",
        patienceDelta: 0,
      },
    },
    {
      id: "demo-q3",
      interviewerId: "interviewer-hr",
      question: "项目延期时你和后端同学出现过分歧，你当时具体做了什么？",
      answer: "我先把阻塞页面列出来，和后端约定先用 mock 数据并联调字段，再把风险同步给组长。最后核心报名流程按时上线，排行榜延后了一天。",
      evaluation: {
        dimension: "communication",
        score: 4,
        tags: ["行动具体", "结果明确"],
        shouldFollowUp: false,
        patienceDelta: 0,
      },
    },
    {
      id: "demo-q4",
      interviewerId: "interviewer-director",
      question: "如果再做一次，你会优先放弃哪个功能，为什么？",
      jdRef: "JD-04",
      answer: "我会先放弃实时排行榜。它不是报名的核心链路，而且带来了额外的一致性问题。当时我们按功能完整度排优先级，没有先守住最重要的报名成功率。",
      evaluation: {
        dimension: "logic",
        score: 4,
        tags: ["取舍清楚", "复盘有效"],
        shouldFollowUp: false,
        patienceDelta: 1,
      },
    },
  ],
};

export const EMPTY_REPORT: ReportData = {
  offerIndex: 0,
  radar: {
    professional: 0,
    logic: 0,
    pressure: 0,
    honesty: 0,
    communication: 0,
  },
  turns: [],
  riskyClaims: [],
  jdMatches: [],
  checklist: [],
  verdict: "还没有形成面试结论。完成问答后，这里会展示本场复盘。",
};

export const LONG_TEXT_REPORT: ReportData = {
  ...DEMO_REPORT,
  offerIndex: 45,
  verdict: "你的项目经历和岗位方向基本对得上，但回答里有两处明显风险：关键数字只有结果，没有说明口径和过程，面试官一追问就会露出空白；遇到连续追问时，你习惯先解释概念，再回头补例子，听起来像在临时组织语言。下一场先把这两处补成能说清楚的完整经历：数字从哪里来、你具体做了什么、最后结果是多少。",
  turns: [
    {
      id: "demo-long-question",
      interviewerId: "interviewer-tech",
      question: "请完整说明你在一个复杂项目中从需求澄清、技术选型、任务拆解、联调上线到复盘优化的全过程，并重点解释当多个方案都能解决问题时，你依据哪些可量化指标做取舍，而不是只罗列你使用过哪些框架和工具？",
      answer: "我会先确认业务目标和约束，再把方案差异转换成可以验证的指标，例如开发成本、上线时间、P95 延迟、错误率和后续维护成本。当时有两个方案都能满足需求，我选了改造成本更高但延迟更低的那个，因为大促期间峰值流量会把旧方案的延迟放大到不可接受。上线后 P95 延迟从 480 毫秒降到 210 毫秒，错误率保持在 0.3% 以下，后续维护也没有增加额外人力。",
      evaluation: {
        dimension: "logic",
        score: 3,
        tags: ["有指标意识", "缺少取舍细节", "可以讲得更短"],
        shouldFollowUp: true,
        followUpQuestion: "请用你亲自经历过的一次技术取舍替换上述方法论，并给出最终数据。",
        patienceDelta: 0,
      },
    },
  ],
};

export const DEMO_SCENARIOS = {
  complete: DEMO_REPORT,
  empty: EMPTY_REPORT,
  long: LONG_TEXT_REPORT,
};

export type DemoScenario = keyof typeof DEMO_SCENARIOS;

export const SCENARIO_LABEL: Record<DemoScenario, string> = {
  complete: "完整一场面试",
  empty: "还没开始面试",
  long: "回答特别长",
};
