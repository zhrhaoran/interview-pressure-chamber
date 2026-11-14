import type {
  InterviewerPersona,
  QuestionTurn,
  ReportData,
  ResumeProfile,
} from "../../contracts/interview";

const profile: ResumeProfile = {
  basics: {
    name: "林晓",
    degree: "本科",
    major: "软件工程",
    targetRole: "前端开发工程师",
  },
  projects: [
    {
      title: "校园招聘智审系统",
      period: "2026.03–2026.06",
      description:
        "负责 React 前端与性能优化，通过虚拟列表和缓存优化，性能提升40%。项目上线介绍中写有用户量破万。",
      metrics: ["性能提升40%", "用户量破万"],
    },
  ],
  skills: ["React", "TypeScript", "Vite", "Node.js"],
  riskyClaims: [
    {
      text: "性能提升40%",
      sourceRef: "校园招聘智审系统·项目描述",
      status: "untested",
    },
    {
      text: "用户量破万",
      sourceRef: "校园招聘智审系统·项目描述",
      status: "untested",
    },
  ],
};

const interviewers: InterviewerPersona[] = [
  {
    id: "interviewer-tech",
    type: "tech",
    name: "张工",
    focus: "项目技术决策、性能指标与测量基线",
    patience: 72,
  },
  {
    id: "interviewer-hr",
    type: "hr",
    name: "周老师",
    focus: "行为经历、求职动机与薪酬沟通",
    patience: 78,
  },
  {
    id: "interviewer-director",
    type: "director",
    name: "陈总",
    focus: "业务价值、诚实度与职业规划",
    patience: 66,
  },
];

const turns: QuestionTurn[] = [
  {
    id: "t-01",
    interviewerId: "interviewer-tech",
    question: "你在简历中写“性能提升40%”，具体优化了哪个指标？",
    resumeRef: "校园招聘智审系统·项目描述",
    answer: "我主要做了虚拟列表和请求缓存，页面确实流畅了一些。",
    evaluation: {
      dimension: "professional",
      score: 3,
      tags: ["正面回应", "缺乏量化"],
      shouldFollowUp: true,
      followUpQuestion: "你还没有回答指标，40%的测量基线是什么？",
      patienceDelta: -8,
    },
  },
  {
    id: "t-02",
    interviewerId: "interviewer-tech",
    question: "你还没有回答指标，40%的测量基线是什么？",
    resumeRef: "校园招聘智审系统·项目描述",
    answer: "大概是优化前后用 Lighthouse 测了一次，具体环境记不太清了。",
    evaluation: {
      dimension: "professional",
      score: 2,
      tags: ["逻辑跳步", "缺乏量化"],
      shouldFollowUp: true,
      followUpQuestion: "请给出优化前后的具体数值和测量条件。",
      patienceDelta: -12,
    },
  },
  {
    id: "t-03",
    interviewerId: "interviewer-tech",
    question: "请给出优化前后的具体数值和测量条件。",
    resumeRef: "校园招聘智审系统·项目描述",
    answer:
      "同一台电脑、同一份一万条数据下，LCP 从约4.2秒降到2.5秒，所以写成约40%。",
    evaluation: {
      dimension: "professional",
      score: 3,
      tags: ["补充证据", "基线明确"],
      shouldFollowUp: false,
      patienceDelta: 4,
    },
  },
  {
    id: "t-04",
    interviewerId: "interviewer-hr",
    question: "讲一次你与队友发生技术分歧的经历，按情境、任务、行动、结果回答。",
    answer:
      "在联调延期时，我负责前端进度；我先对齐接口优先级，再把页面拆成可独立验收的三段，最后提前半天完成联调。",
    evaluation: {
      dimension: "logic",
      score: 4,
      tags: ["STAR结构", "结论明确"],
      shouldFollowUp: false,
      patienceDelta: 3,
    },
  },
  {
    id: "t-05",
    interviewerId: "interviewer-director",
    question:
      "JD要求能独立负责真实上线项目。你写的“用户量破万”来自哪个统计平台？",
    jdRef: "req-2",
    resumeRef: "校园招聘智审系统·项目描述",
    answer: "其实是课程演示时生成过一万条测试数据，不是一万名真实用户。",
    evaluation: {
      dimension: "honesty",
      score: 2,
      tags: ["被问穿", "表述误导"],
      shouldFollowUp: false,
      patienceDelta: -18,
    },
  },
  {
    id: "t-06",
    interviewerId: "interviewer-hr",
    question: "这个岗位的预算只有八千，而你期望一万二，你怎么看？",
    answer:
      "我会先确认岗位职责和整体薪酬结构。如果成长空间与职责匹配，可以讨论综合方案，但希望评估口径一致。",
    evaluation: {
      dimension: "pressure",
      score: 3,
      tags: ["情绪稳定", "回答可更聚焦"],
      shouldFollowUp: false,
      patienceDelta: -3,
    },
  },
  {
    id: "t-07",
    interviewerId: "interviewer-director",
    question: "最后，你有什么想问我们的？",
    answer:
      "如果这个岗位入职后三个月只能验证一件业务成果，您最希望我优先证明哪一件事？",
    evaluation: {
      dimension: "communication",
      score: 4,
      tags: ["问题具体", "关注业务价值"],
      shouldFollowUp: false,
      patienceDelta: 5,
    },
  },
];

const report: ReportData = {
  offerIndex: 63,
  radar: {
    professional: 2.7,
    logic: 4,
    pressure: 3,
    honesty: 2,
    communication: 4,
  },
  turns,
  riskyClaims: [
    {
      text: "性能提升40%",
      sourceRef: "校园招聘智审系统·项目描述",
      status: "verified",
    },
    {
      text: "用户量破万",
      sourceRef: "校园招聘智审系统·项目描述",
      status: "exposed",
    },
  ],
  jdMatches: [
    {
      id: "req-1",
      text: "熟悉 React 与 TypeScript，具备复杂页面开发能力",
      match: "full",
      evidence: "负责 React 前端与性能优化",
    },
    {
      id: "req-2",
      text: "具备真实上线项目经验，并能说明业务成果",
      match: "weak",
      evidence: "项目上线介绍中写有用户量破万",
    },
    {
      id: "req-3",
      text: "熟悉 CI/CD 与自动化测试体系",
      match: "missing",
    },
  ],
  checklist: [
    "为性能数据补齐测量设备、样本、指标定义和多次测试结果。",
    "将“用户量破万”改为“构造一万条测试数据”，避免把测试规模写成真实用户规模。",
    "补充 CI/CD 与自动化测试实践，或准备清晰的学习计划。",
    "压薪回答先回应预算，再说明依据和可谈条件，减少绕弯。",
  ],
  verdict: "基础能过初筛，但简历里的每一个数字都必须先过自己这一关。",
  handbookItems: [
    {
      turnId: "t-02",
      idealAnswerOutline:
        "指标名称 → 优化前后数值 → 测试环境与样本 → 重复测量方式 → 归因边界",
      repairAdvice: "没有可靠测量时，不写精确百分比。",
    },
    {
      turnId: "t-05",
      idealAnswerOutline:
        "真实项目阶段 → 实际使用对象 → 数据来源 → 自己承担的工作 → 可验证结果",
      repairAdvice: "把“用户量破万”改为“构造一万条测试数据用于性能验证”。",
    },
    {
      turnId: "t-06",
      idealAnswerOutline:
        "理解预算 → 说明期望依据 → 确认职责与总薪酬 → 给出可谈范围",
    },
  ],
};

export const DEMO_SESSION = {
  profile,
  interviewers,
  turns,
  report,
} as const;
