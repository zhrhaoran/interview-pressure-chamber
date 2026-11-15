import type {
  AnswerEvaluation,
  InterviewerPersona,
  JDRequirement,
  PressureLevel,
  QuestionTurn,
  ReportData,
  ResumeProfile,
} from "../types";

/**
 * 演示模式预置剧本（接口文档第 1 节的 DEMO_SESSION）。
 * 结构必须由 UI 与引擎（voice-asr）共享：实战模式跑通后，
 * 引擎返回的字段要和这里逐一对齐，UI 侧不需要改一行。
 */

const PROFILE: ResumeProfile = {
  basics: {
    name: "陈亦然",
    degree: "本科 · 2027 届",
    major: "软件工程",
    targetRole: "后端开发工程师",
  },
  projects: [
    {
      title: "校园二手交易平台",
      period: "2025.03 - 2025.07",
      description:
        "面向校内用户的二手交易站点，负责交易与库存链路，引入 Redis 做商品列表缓存，用线程池合并批量查询。",
      metrics: ["接口 P99 从 820ms 降到 190ms", "支撑日均 3000 订单"],
    },
    {
      title: "分布式爬虫调度系统",
      period: "2024.09 - 2024.12",
      description: "课程项目，做任务分片与失败重试，单机起步后拆成多 worker。",
      metrics: ["并发处理能力提升 5 倍"],
    },
  ],
  skills: [
    "Java",
    "Spring Boot",
    "MySQL",
    "Redis",
    "Kafka",
    "JVM 内存模型与 GC 调优",
    "Docker",
  ],
  riskyClaims: [
    {
      text: "接口 P99 从 820ms 降到 190ms",
      sourceRef: "校园二手交易平台 · 性能优化段",
      status: "untested",
    },
    {
      text: "支撑日均 3000 订单",
      sourceRef: "校园二手交易平台 · 数据段",
      status: "untested",
    },
    {
      text: "熟悉 JVM 内存模型与 GC 调优",
      sourceRef: "技能栏",
      status: "untested",
    },
  ],
};

const REQUIREMENTS: JDRequirement[] = [
  {
    id: "req-1",
    text: "扎实的 Java 基础，理解并发编程与常见线程模型",
    match: "full",
    evidence: "简历写了线程池合并批量查询，能说出核心线程数取值依据",
  },
  {
    id: "req-2",
    text: "熟悉 MySQL，理解索引原理与查询优化",
    match: "full",
    evidence: "项目一中提到慢查询治理与唯一索引约束",
  },
  {
    id: "req-3",
    text: "有高并发线上系统的实战经验",
    match: "weak",
    evidence: "日均 3000 单来自本地压测，不是线上流量",
  },
  { id: "req-4", text: "熟悉 Kafka 或同类消息队列", match: "missing" },
  { id: "req-5", text: "具备分布式系统的设计与取舍能力", match: "missing" },
  {
    id: "req-6",
    text: "良好的沟通与跨团队协作能力",
    match: "weak",
    evidence: "四人小组负责交易与库存，但没写协作方式",
  },
];

const INTERVIEWERS: InterviewerPersona[] = [
  {
    id: "interviewer-tech",
    type: "tech",
    name: "张工",
    focus: "只关心数字是怎么测出来的",
    patience: 70,
  },
  {
    id: "interviewer-director",
    type: "director",
    name: "王总监",
    focus: "问你为什么这么设计，而不是那样",
    patience: 60,
  },
  {
    id: "interviewer-hr",
    type: "hr",
    name: "李姐",
    focus: "抠清楚这个项目到底是谁做的",
    patience: 82,
  },
];

interface ScriptEntry {
  turnId: string;
  interviewerId: string;
  question: string;
  jdRef?: string;
  resumeRef?: string;
  /** 自动演示时填入的回答；用户自己打字则以此为准。 */
  scriptedAnswer: string;
  evaluation: AnswerEvaluation;
}

const SCRIPT: ScriptEntry[] = [
  {
    turnId: "t-01",
    interviewerId: "interviewer-tech",
    question:
      "先看你简历里这句：接口 P99 从 820ms 降到 190ms。这个 820 的基线，是在什么流量下测出来的？",
    resumeRef: "校园二手交易平台 · 性能优化段",
    scriptedAnswer: "我用 JMeter 起了 50 个线程持续打了 60 秒，本地环境跑的。",
    evaluation: {
      dimension: "professional",
      score: 3,
      tags: ["正面回应", "基线口径不清"],
      shouldFollowUp: true,
      followUpQuestion: "50 线程是你自己拍的，还是按真实流量估出来的？",
      patienceDelta: -8,
    },
  },
  {
    turnId: "t-02",
    interviewerId: "interviewer-tech",
    question:
      "追问：优化到 190ms 之后，你怎么确认不是缓存把数据库挡掉了？压测期间的缓存命中率是多少？",
    resumeRef: "校园二手交易平台 · 性能优化段",
    scriptedAnswer: "命中率我大概记得是八成多……这个指标我当时没专门统计。",
    evaluation: {
      dimension: "honesty",
      score: 1,
      tags: ["回避量化", "数据没有可比性"],
      shouldFollowUp: true,
      followUpQuestion: "那也就是说，优化前后的对比其实不成立，对吗？",
      patienceDelta: -15,
    },
  },
  {
    turnId: "t-03",
    interviewerId: "interviewer-tech",
    question: "那说一个你能确认的。你写的线程合并，核心线程数设了多少？为什么是这个数？",
    resumeRef: "校园二手交易平台 · 性能优化段",
    scriptedAnswer:
      "设成 CPU 核数的两倍。这个项目大部分请求卡在等数据库，属于 IO 密集，所以按经验公式放大。",
    evaluation: {
      dimension: "professional",
      score: 4,
      tags: ["有取值依据", "能区分 IO 与 CPU 密集"],
      shouldFollowUp: false,
      patienceDelta: -2,
    },
  },
  {
    turnId: "t-04",
    interviewerId: "interviewer-director",
    question: "细节我不问了，问一句大的：这个项目为什么要上 Redis？不上的行不行？",
    resumeRef: "校园二手交易平台 · 技术选型段",
    scriptedAnswer: "不上也行吧……就是商品列表每次查库确实慢，然后就看别人都这么用。",
    evaluation: {
      dimension: "logic",
      score: 2,
      tags: ["结论先行缺失", "被动解释", "以他人做法代替论证"],
      shouldFollowUp: true,
      followUpQuestion: "所以你是在事后给一个已经写完的方案找理由？",
      patienceDelta: -12,
    },
  },
  {
    turnId: "t-05",
    interviewerId: "interviewer-director",
    question: "如果现在坐在你对面的是你自己在面试自己，这个设计你给自己打几分？",
    scriptedAnswer: "60 分。缓存一致性我根本没处理，商品改价之后列表会脏一阵子。",
    evaluation: {
      dimension: "honesty",
      score: 4,
      tags: ["主动暴露缺陷", "有自我评估", "能指出具体失效场景"],
      shouldFollowUp: false,
      patienceDelta: 8,
    },
  },
  {
    turnId: "t-06",
    interviewerId: "interviewer-hr",
    question: "日均 3000 单——这个项目一共几个人？你自己负责哪一块？",
    resumeRef: "校园二手交易平台 · 数据段",
    scriptedAnswer: "四个人，我负责交易和库存这两块。",
    evaluation: {
      dimension: "communication",
      score: 3,
      tags: ["回答直接", "没说清分工边界"],
      shouldFollowUp: false,
      patienceDelta: -5,
    },
  },
  {
    turnId: "t-07",
    interviewerId: "interviewer-hr",
    question: "库存超卖你们是怎么防的？",
    jdRef: "req-1",
    scriptedAnswer: "数据库加了唯一索引……哦不对，超卖应该还是乐观锁在挡。",
    evaluation: {
      dimension: "professional",
      score: 2,
      tags: ["方案不确定", "临场改口"],
      shouldFollowUp: true,
      followUpQuestion: "乐观锁的话，冲突之后的重试你放在哪一层做？",
      patienceDelta: -10,
    },
  },
  {
    turnId: "t-08",
    interviewerId: "interviewer-tech",
    question:
      "最后一个。你技能栏写了 Kafka，那说说 partition 和 consumer group 之间到底是什么关系。",
    jdRef: "req-4",
    resumeRef: "技能栏",
    scriptedAnswer: "这块我了解得比较浅，只是跟着教程跑通过，说不太清楚。",
    evaluation: {
      dimension: "honesty",
      score: 3,
      tags: ["承认边界", "未强行编造"],
      shouldFollowUp: false,
      patienceDelta: 0,
    },
  },
];

const REPORT: ReportData = {
  offerIndex: 54,
  radar: {
    professional: 2.8,
    logic: 2.2,
    pressure: 2.5,
    honesty: 3.4,
    communication: 3.1,
  },
  turns: [],
  riskyClaims: [
    {
      text: "接口 P99 从 820ms 降到 190ms",
      sourceRef: "校园二手交易平台 · 性能优化段",
      status: "exposed",
    },
    {
      text: "支撑日均 3000 订单",
      sourceRef: "校园二手交易平台 · 数据段",
      status: "exposed",
    },
    {
      text: "熟悉 JVM 内存模型与 GC 调优",
      sourceRef: "技能栏",
      status: "untested",
    },
  ],
  jdMatches: REQUIREMENTS,
  checklist: [
    "把「P99 从 820 降到 190」重写成有口径的版本：多少并发、什么环境、命中率多少，测不出来就先别写。",
    "缓存一致性必须能讲：改价后列表脏读，你的方案是过期时间、双写还是订阅 binlog，选一个并说清代价。",
    "库存超卖的答法要固定成一句话：乐观锁 update ... where stock > 0，重试放在 service 层，别再提唯一索引。",
    "技能栏删掉 Kafka，或者补到能讲 partition 与 consumer group 的再平衡，JD 里这是硬要求。",
    "把「四个人里的两块」讲成有边界的分工：接口是你定的还是商量的，冲突怎么解决——这是 req-6 唯一的证据来源。",
  ],
  verdict: "数据经不起追问，但你还没到编——把每个数字的测量口径补上，就是另一场面试。",
};

export const DEMO_SESSION = {
  profile: PROFILE,
  requirements: REQUIREMENTS,
  interviewers: INTERVIEWERS,
  script: SCRIPT,
  report: REPORT,
};

/** 面试进行中的可变状态，引擎在真实实现里对应 sessionId 下的服务端会话。 */
export interface DemoRunState {
  sessionId: string;
  pressure: PressureLevel;
  script: ScriptEntry[];
  interviewers: InterviewerPersona[];
  turns: QuestionTurn[];
  cursor: number;
  finished: boolean;
}

export function createRunState(): DemoRunState {
  return {
    sessionId: "demo-session",
    pressure: "standard",
    script: [],
    interviewers: INTERVIEWERS.map((p) => ({ ...p })),
    turns: [],
    cursor: 0,
    finished: false,
  };
}
