import { useEffect, useRef, useState } from "react";
import {
  DIMENSION_LABEL,
  DIMENSIONS,
  PRESSURE_HINT,
  PRESSURE_LABEL,
  type Dimension,
  type JDRequirement,
  type PressureLevel,
  type ReportData,
  type RiskyClaim,
} from "../../src/types";
import { RadarChart } from "./RadarChart";
import { interviewerLabel } from "../interviewer-label";
import "./report.css";

export interface ReportViewProps {
  report: ReportData;
  pressure: PressureLevel;
}

type Tone = "ok" | "warn" | "danger" | "neutral";
type ScoreTone = Exclude<Tone, "neutral">;
type ReportTurn = ReportData["turns"][number];

type ReplayFilter =
  | { kind: "all" }
  | { kind: "dimension"; dimension: Dimension }
  | { kind: "jd"; id: string }
  | { kind: "interviewer"; id: string }
  | { kind: "turn"; id: string }
  | { kind: "weak" };

const MATCH_TONE: Record<JDRequirement["match"], Tone> = {
  full: "ok",
  weak: "warn",
  missing: "danger",
};

const MATCH_LABEL_PLAIN: Record<JDRequirement["match"], string> = {
  full: "对得上",
  weak: "只差一点",
  missing: "对不上",
};

const CLAIM_LABEL: Record<RiskyClaim["status"], string> = {
  untested: "这场没问到",
  verified: "经住了追问",
  exposed: "被问穿了",
};

const CLAIM_TONE: Record<RiskyClaim["status"], Tone> = {
  untested: "neutral",
  verified: "ok",
  exposed: "danger",
};

const CLAIM_ADVICE: Record<RiskyClaim["status"], string> = {
  exposed: "下一场还会被追问：补细节，补不出来就从简历删掉。",
  verified: "已经经住追问。保留，练成 30 秒能讲完。",
  untested: "这场没问到，不代表安全。先准备一句能展开的解释。",
};

const MATCH_ADVICE: Record<JDRequirement["match"], string> = {
  full: "这条能直接讲，面试时主动说，别等追问。",
  weak: "现在只有方向，缺具体例子。补一个数字、场景或结果。",
  missing: "没做过就说没做过，再讲一个最接近的经历。",
};

function scoreTone(score: number): ScoreTone {
  if (score >= 4) return "ok";
  if (score >= 3) return "warn";
  return "danger";
}

function isPracticeTurn(turn: ReportTurn) {
  return Boolean(turn.evaluation && (turn.evaluation.score <= 3 || turn.evaluation.shouldFollowUp));
}

function turnFlag(turn: ReportTurn): { label: string; tone: "warn" | "danger" } | null {
  if (!turn.evaluation) return null;
  if (turn.evaluation.score <= 2) return { label: "优先重答", tone: "danger" };
  if (turn.evaluation.shouldFollowUp) return { label: "还会被追问", tone: "warn" };
  if (turn.evaluation.score === 3) return { label: "可以再打磨", tone: "warn" };
  return null;
}

function normalizeRef(value?: string) {
  return (value ?? "")
    .replace(/\s+/g, "")
    .replace(/^简历[·•.]?/, "")
    .replace(/[·•.]/g, "");
}

function findLinkedClaim(turn: ReportTurn, claims: RiskyClaim[]) {
  const ref = normalizeRef(turn.resumeRef);
  if (!ref) return undefined;
  return claims.find((claim) => {
    const claimRef = normalizeRef(claim.sourceRef);
    return Boolean(claimRef) && (claimRef === ref || claimRef.includes(ref) || ref.includes(claimRef));
  });
}

function findLinkedJd(turn: ReportTurn, matches: JDRequirement[]) {
  const refs = (turn.jdRef ?? "").split(/[\s,，、/]+/).filter(Boolean);
  if (!refs.length) return undefined;
  return matches.find((requirement) => refs.includes(requirement.id));
}

function excerptText(value: string | undefined, max: number) {
  const compact = (value ?? "").replace(/\s+/g, " ").trim();
  return compact.length > max ? `${compact.slice(0, max)}…` : compact;
}

function inferChainRootCause(turn: ReportTurn, claim?: RiskyClaim, jd?: JDRequirement) {
  const signals = (turn.evaluation?.tags ?? []).join(" ");
  if (/口径|指标|数据|数字/.test(signals)) {
    return "这个数字没有先说明口径，面试官一追问就需要临时解释。下一场先把数字的来源和范围准备好。";
  }
  if (/案例|经历|细节|证据/.test(signals)) {
    return "只讲了结论或方法，没有讲你亲手做了什么、最后结果是多少。";
  }
  if (/结构|逻辑|顺序|取舍/.test(signals)) {
    return "回答少了背景、动作或结果中的一块，面试官只能继续追问。";
  }
  if (claim?.status === "exposed") {
    return "简历里这句话没有接住追问：你说的和简历写的对不上。";
  }
  if (jd?.match === "missing") {
    return "岗位要求摆在那，但这场没有讲出对应的实际场景或结果。";
  }
  if (turn.evaluation?.shouldFollowUp) {
    return "回答停在结论上，没有给面试官能继续追问的细节。";
  }
  return "这题得分偏低，回答还没讲完整。";
}


type IndexedTurn = { turn: ReportTurn; questionIndex: number };
type ActionSource = { label: string; anchor: string };

const EVIDENCE_KEYWORDS: Array<[string, number]> = [
  ["微服务", 4], ["分布式", 4], ["命中率", 3], ["QPS", 3], ["压测", 3],
  ["缓存", 3], ["失效", 3], ["限流", 3], ["熔断", 3], ["链路", 3], ["追踪", 3],
  ["峰值", 3], ["日活", 3], ["口径", 3], ["取舍", 3], ["延期", 3], ["分歧", 3], ["故障", 3],
  ["数据库", 3], ["指标", 2], ["数字", 2], ["数据", 2], ["用户", 2], ["注册", 2],
  ["在线", 2], ["并发", 2], ["延迟", 2], ["测试", 2], ["优化", 2], ["性能", 2],
  ["前端", 2], ["后端", 2], ["案例", 2], ["介绍", 2], ["动作", 2], ["场景", 2],
  ["复盘", 2], ["沟通", 2], ["追问", 2], ["简历", 2], ["证据", 2], ["需求", 2],
  ["选型", 2], ["拆解", 2], ["联调", 2], ["上线", 2], ["排查", 2], ["监控", 2],
  ["项目", 1], ["业务", 1], ["结果", 1], ["团队", 1],
];

function toGrams(value: string) {
  const compact = value.replace(/[^\p{Script=Han}a-zA-Z0-9]+/gu, "");
  const grams = new Set<string>();
  for (let index = 0; index < compact.length - 1; index += 1) {
    grams.add(compact.slice(index, index + 2));
  }
  return grams;
}

function matchScore(baseText: string, target: string) {
  let total = 0;
  let hit = 0;
  EVIDENCE_KEYWORDS.forEach(([keyword, weight]) => {
    if (!baseText.includes(keyword)) return;
    total += weight;
    if (target.includes(keyword)) hit += weight;
  });
  const keywordScore = total ? hit / total : 0;
  if (keywordScore >= 0.3) return keywordScore;
  const grams = toGrams(baseText);
  const targetGrams = toGrams(target);
  if (!grams.size || !targetGrams.size) return keywordScore;
  let gramHit = 0;
  grams.forEach((gram) => {
    if (targetGrams.has(gram)) gramHit += 1;
  });
  const gramScore = gramHit / grams.size;
  return gramScore >= 0.14 ? gramScore : 0;
}

function findActionSource(
  item: string,
  turns: IndexedTurn[],
  claims: RiskyClaim[],
  matches: JDRequirement[],
): ActionSource | null {
  const best: { ratio: number; source: ActionSource | null } = { ratio: 0, source: null };
  const consider = (ratio: number, source: ActionSource) => {
    if (ratio > best.ratio) {
      best.ratio = ratio;
      best.source = source;
    }
  };
  turns.forEach(({ turn, questionIndex }) => {
    if (!turn.evaluation) return;
    const target = [
      turn.question,
      turn.answer,
      ...turn.evaluation.tags,
      turn.evaluation.followUpQuestion ?? "",
    ].join(" ");
    consider(matchScore(item, target), {
      label: `对应 Q${String(questionIndex + 1).padStart(2, "0")} · ${DIMENSION_LABEL[turn.evaluation.dimension]}`,
      anchor: "#m7-replay",
    });
  });
  claims.forEach((claim) => {
    consider(matchScore(item, `${claim.text} ${claim.sourceRef}`), {
      label: "对应简历表述",
      anchor: "#m7-evidence",
    });
  });
  matches.forEach((requirement) => {
    consider(matchScore(item, `${requirement.text} ${requirement.evidence ?? ""}`), {
      label: `对应 ${requirement.id}`,
      anchor: "#m7-evidence",
    });
  });
  return best.ratio >= 0.2 ? best.source : null;
}

function pickChainAction(turn: ReportTurn, checklist: string[]) {
  const source = [
    turn.question,
    ...(turn.evaluation?.tags ?? []),
    turn.evaluation?.followUpQuestion ?? "",
  ].join(" ");
  const best: { ratio: number; item: string } = { ratio: 0, item: "" };
  checklist.forEach((item) => {
    const ratio = matchScore(source, item);
    if (ratio > best.ratio) {
      best.ratio = ratio;
      best.item = item.trim();
    }
  });
  if (best.item && best.ratio >= 0.2) {
    return { text: best.item, source: "来自下一场准备清单" };
  }
  if (turn.evaluation?.followUpQuestion) {
    return { text: turn.evaluation.followUpQuestion, source: "先把面试官的下一问练熟" };
  }
  return {
    text: "把这题按“背景、你做了什么、结果是多少”重讲一遍，补上能说清楚的数字。",
    source: "根据这场回答整理",
  };
}

function pickActionForText(source: string, checklist: string[], fallback: string) {
  let best = { ratio: 0, item: "" };
  checklist.forEach((item) => {
    const ratio = matchScore(source, item);
    if (ratio > best.ratio) best = { ratio, item: item.trim() };
  });
  return best.item && best.ratio >= 0.2 ? best.item : fallback;
}

function useCountUp(value: number, duration = 900) {
  const [display, setDisplay] = useState(value);
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setDisplay(value);
      return;
    }
    let frame = 0;
    const startedAt = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(value * eased));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, duration]);
  return display;
}

function EmptyState({ children }: { children: string }) {
  return <p className="m7-empty">{children}</p>;
}

function SectionHeading({
  number,
  title,
  description,
  id,
}: {
  number: string;
  title: string;
  description: string;
  id: string;
}) {
  return (
    <div className="m7-section-heading">
      <div>
        <p className="m7-section-heading__kicker">{number}</p>
        <h2 id={id}>{title}</h2>
      </div>
      <p>{description}</p>
    </div>
  );
}

function buildRadarReading(
  report: ReportData,
  strongest: Dimension,
  weakest: Dimension,
  covered: Dimension[],
): string {
  if (!report.turns.length || !covered.length) {
    return "这场还没有足够的能力分数。先完成几轮问答，再看这张图。";
  }
  if (covered.length === 1) {
    return `这场只问到「${DIMENSION_LABEL[strongest]}」，其他几项还没被问到，分数先别当真。`;
  }
  const top = report.radar[strongest];
  const low = report.radar[weakest];
  if (top - low < 0.3) {
    return `几项分数都在 ${low.toFixed(1)} 到 ${top.toFixed(1)} 之间，比较平均：没有明显强项，也没有明显短板。下一场专门找一题把差距拉开。`;
  }
  switch (weakest) {
    case "pressure":
      return "你的表达和内容不算弱，最拖后腿的是抗压：面试官一连续追问，分数就往下掉。下一场先练“被追问时别急着解释，先把问题听完整”。";
    case "honesty":
      return "不是不会说，是有些话经不起追问。简历里的数字和说法，要先准备好能拿出来的过程。";
    case "professional":
      return "整体表达还算清楚，但专业细节不够扎实。面试官往深处问，回答容易停在概念上。";
    case "logic":
      return "你知道的点不少，但回答顺序不稳。面试官听完不容易抓住你的结论，下一场先把“背景、动作、结果”说顺。";
    case "communication":
      return "内容有，但讲出来不够清楚。面试官要费劲才能听懂你的重点，下一场先练一句话说结论。";
    default:
      return `最强的是「${DIMENSION_LABEL[strongest]}」，最弱的是「${DIMENSION_LABEL[weakest]}」。下一场先补最弱的一项，把具体例子和结果讲出来。`;
  }
}

function DangerCard({
  index,
  label,
  meta,
  title,
  quote,
  why,
  next,
  actionLabel,
  onAction,
}: {
  index: string;
  label: string;
  meta: string;
  title: string;
  quote?: { label: string; text: string };
  why: string;
  next: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <li className="m7-danger-card">
      <div className="m7-danger-card__head">
        <span className="m7-danger-card__number">{index}</span>
        <span className="m7-danger-card__label">{label}</span>
        <span className="m7-danger-card__meta">{meta}</span>
      </div>
      <h3>{title}</h3>
      {quote ? (
        <blockquote className="m7-danger-card__quote">
          <span>{quote.label}</span>
          <p>{quote.text}</p>
        </blockquote>
      ) : null}
      <p className="m7-danger-card__why">{why}</p>
      <div className="m7-danger-card__next">
        <span>下一场这样说</span>
        <p>{next}</p>
      </div>
      <button type="button" onClick={onAction}>{actionLabel} →</button>
    </li>
  );
}

export function ReportView({ report, pressure }: ReportViewProps) {
  const [replayFilter, setReplayFilter] = useState<ReplayFilter>({ kind: "all" });
  const [detailsOpen, setDetailsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const offerDisplay = useCountUp(report.offerIndex);
  const indexedTurns = report.turns.map((turn, questionIndex) => ({ turn, questionIndex }));
  const interviewerGroups = (() => {
    const grouped = new Map<string, { turn: ReportTurn; questionIndex: number }[]>();
    indexedTurns.forEach((entry) => {
      const id = entry.turn.interviewerId?.trim() || "面试官";
      const list = grouped.get(id) ?? [];
      list.push(entry);
      grouped.set(id, list);
    });

    return [...grouped.entries()]
      .map(([id, entries]) => {
        const ordered = [...entries].sort((a, b) => a.questionIndex - b.questionIndex);
        const evaluated = ordered.filter(({ turn }) => turn.evaluation);
        const ranked = [...evaluated].sort(
          (a, b) =>
            a.turn.evaluation!.score - b.turn.evaluation!.score ||
            a.turn.evaluation!.patienceDelta - b.turn.evaluation!.patienceDelta ||
            a.questionIndex - b.questionIndex,
        );
        let longestChain = 0;
        let run = 0;
        ordered.forEach((entry, index) => {
          const previous = ordered[index - 1];
          const continuing =
            index > 0 &&
            previous.questionIndex + 1 === entry.questionIndex &&
            Boolean(previous.turn.evaluation?.shouldFollowUp);
          run = continuing ? run + 1 : 1;
          longestChain = Math.max(longestChain, run);
        });
        const average = evaluated.length
          ? evaluated.reduce((sum, { turn }) => sum + (turn.evaluation?.score ?? 0), 0) / evaluated.length
          : null;

        return {
          id,
          name: interviewerLabel(id),
          turnCount: ordered.length,
          average,
          followUps: evaluated.filter(({ turn }) => turn.evaluation!.shouldFollowUp).length,
          longestChain,
          worst: ranked[0],
          lowest: ranked[0]?.turn.evaluation?.score ?? null,
        };
      })
      .sort(
        (a, b) =>
          b.followUps - a.followUps ||
          (a.average ?? 0) - (b.average ?? 0) ||
          b.turnCount - a.turnCount,
      );
  })();
  const visibleTurns = indexedTurns.filter(({ turn }) => {
    if (replayFilter.kind === "dimension") return turn.evaluation?.dimension === replayFilter.dimension;
    if (replayFilter.kind === "jd") return turn.jdRef?.trim() === replayFilter.id;
    if (replayFilter.kind === "interviewer") {
      return (turn.interviewerId?.trim() || "面试官") === replayFilter.id;
    }
    if (replayFilter.kind === "turn") return turn.id === replayFilter.id;
    if (replayFilter.kind === "weak") return isPracticeTurn(turn);
    return true;
  });
  const evaluatedTurns = indexedTurns.filter(({ turn }) => turn.evaluation);
  const hasOnlyStrongTurns =
    evaluatedTurns.length > 0 && evaluatedTurns.every(({ turn }) => turn.evaluation!.score > 3);
  const followUpTurns = evaluatedTurns.filter(({ turn }) => turn.evaluation!.shouldFollowUp);
  const practiceTurnCount = indexedTurns.filter(({ turn }) => isPracticeTurn(turn)).length;
  const dimensionStats = DIMENSIONS.reduce(
    (stats, dimension) => {
      const related = indexedTurns.filter(({ turn }) => turn.evaluation?.dimension === dimension);
      stats[dimension] = {
        count: related.length,
        followUps: related.filter(({ turn }) => turn.evaluation!.shouldFollowUp).length,
      };
      return stats;
    },
    {} as Record<Dimension, { count: number; followUps: number }>,
  );
  const followUpHotspot = DIMENSIONS.map((dimension) => ({ dimension, ...dimensionStats[dimension] })).sort(
    (a, b) => b.followUps - a.followUps,
  )[0];
  const hasFollowUpInsight = followUpHotspot.followUps > 0;
  const topInterviewer = interviewerGroups.find((group) => group.followUps > 0);
  const lowestTurn = [...evaluatedTurns].sort(
    (a, b) => a.turn.evaluation!.score - b.turn.evaluation!.score || a.questionIndex - b.questionIndex,
  )[0];
  const lowestIsUseful = Boolean(
    lowestTurn && (lowestTurn.turn.evaluation!.score <= 3 || lowestTurn.turn.evaluation!.shouldFollowUp),
  );
  const exposedClaim =
    report.riskyClaims.find((claim) => claim.status === "exposed") ??
    report.riskyClaims.find((claim) => claim.status === "untested");
  const missingRequirement =
    report.jdMatches.find((requirement) => requirement.match === "missing") ??
    report.jdMatches.find((requirement) => requirement.match === "weak");
  const rankedDimensions = [...DIMENSIONS].sort((a, b) => report.radar[b] - report.radar[a]);
  const coveredRanked = rankedDimensions.filter((dimension) => dimensionStats[dimension].count > 0);
  const strongest = coveredRanked[0] ?? rankedDimensions[0];
  const weakest = coveredRanked[coveredRanked.length - 1] ?? rankedDimensions[rankedDimensions.length - 1];
  const uncoveredDimensions = DIMENSIONS.filter((dimension) => dimensionStats[dimension].count === 0);
  const hasDimensionInsight = report.turns.length > 0 && report.radar[strongest] !== report.radar[weakest];
  const singleCovered = coveredRanked.length === 1;
  const exposedCount = report.riskyClaims.filter((claim) => claim.status === "exposed").length;
  const missingCount = report.jdMatches.filter((requirement) => requirement.match === "missing").length;
  const fullCount = report.jdMatches.filter((requirement) => requirement.match === "full").length;
  const weakCount = report.jdMatches.filter((requirement) => requirement.match === "weak").length;
  const chain = (() => {
    const candidates = indexedTurns
      .filter(({ turn }) => turn.evaluation && isPracticeTurn(turn))
      .map(({ turn, questionIndex }) => {
        const claim = findLinkedClaim(turn, report.riskyClaims);
        const jd = findLinkedJd(turn, report.jdMatches);
        const isLowest = lowestTurn?.turn.id === turn.id;
        const weight =
          (turn.evaluation!.score <= 2 ? 4 : turn.evaluation!.score === 3 ? 2 : 0) +
          (turn.evaluation!.shouldFollowUp ? 2 : 0) +
          (claim?.status === "exposed" ? 4 : claim?.status === "untested" ? 1 : 0) +
          (jd?.match === "missing" ? 3 : jd?.match === "weak" ? 2 : 0) +
          (isLowest ? 2 : 0);
        return {
          turn,
          questionIndex,
          claim,
          jd,
          isLowest,
          weight,
          rootCause: inferChainRootCause(turn, claim, jd),
        };
      })
      .sort(
        (a, b) =>
          b.weight - a.weight ||
          a.turn.evaluation!.score - b.turn.evaluation!.score ||
          a.questionIndex - b.questionIndex,
      );
    return candidates[0] ?? null;
  })();
  const primaryTurnEntry = lowestIsUseful
    ? lowestTurn
    : chain
      ? { turn: chain.turn, questionIndex: chain.questionIndex }
      : undefined;
  const primaryLinkedClaim = primaryTurnEntry
    ? findLinkedClaim(primaryTurnEntry.turn, report.riskyClaims)
    : undefined;
  const primaryLinkedJd = primaryTurnEntry
    ? findLinkedJd(primaryTurnEntry.turn, report.jdMatches)
    : undefined;
  const primaryRootCause = primaryTurnEntry
    ? inferChainRootCause(primaryTurnEntry.turn, primaryLinkedClaim, primaryLinkedJd)
    : "";
  const primaryAction = primaryTurnEntry ? pickChainAction(primaryTurnEntry.turn, report.checklist) : null;
  const primaryQuestion = primaryTurnEntry
    ? `Q${String(primaryTurnEntry.questionIndex + 1).padStart(2, "0")}`
    : "";
  const dangerCount = [Boolean(primaryTurnEntry), Boolean(exposedClaim), Boolean(missingRequirement)].filter(Boolean).length;
  const radarReading = buildRadarReading(report, strongest, weakest, coveredRanked);
  const primaryClaimIsShown = Boolean(
    primaryLinkedClaim && exposedClaim && primaryLinkedClaim.text === exposedClaim.text,
  );
  const primaryJdIsShown = Boolean(
    primaryLinkedJd && missingRequirement && primaryLinkedJd.id === missingRequirement.id,
  );
  const dangerNote = (() => {
    if (!primaryTurnEntry) return "";
    if (primaryClaimIsShown && primaryJdIsShown) {
      return `第 1 件同时对上了第 2、3 件。先把 ${primaryQuestion} 重答，三个问题能一起解决。`;
    }
    if (primaryClaimIsShown) {
      return `第 1 件和第 2 件指向同一处。先把 ${primaryQuestion} 重答，简历里那句话才有证据。`;
    }
    if (primaryJdIsShown) {
      return `第 1 件正好对应第 3 件那条岗位要求。先把 ${primaryQuestion} 重答成带场景和结果的版本。`;
    }
    return `三件事里，先练第 1 件 ${primaryQuestion}。它同时影响面试官追问和下一场的准备顺序。`;
  })();
  const actionSources = report.checklist.map((item) =>
    findActionSource(item, indexedTurns, report.riskyClaims, report.jdMatches),
  );

  useEffect(() => {
    setDetailsOpen(false);
    setReplayFilter({ kind: "all" });
  }, [report, pressure]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const nodes = Array.from(root.querySelectorAll<HTMLElement>(".m7-reveal"));
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce || !("IntersectionObserver" in window)) {
      nodes.forEach((node) => node.classList.add("is-visible"));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -6% 0px" },
    );
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [report, pressure, detailsOpen]);

  const scrollToId = (id: string) => {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
  };

  const openDetailsAt = (id: string) => {
    setDetailsOpen(true);
    scrollToId(id);
  };

  const openReplay = (nextFilter: ReplayFilter) => {
    setReplayFilter(nextFilter);
    openDetailsAt("m7-replay");
  };

  const openEvidence = () => openDetailsAt("m7-evidence");

  const clearReplayFilter = () => setReplayFilter({ kind: "all" });

  const toggleDimension = (dimension: Dimension) => {
    if (replayFilter.kind === "dimension" && replayFilter.dimension === dimension) {
      clearReplayFilter();
      return;
    }
    openReplay({ kind: "dimension", dimension });
  };

  const replayStatus =
    replayFilter.kind === "dimension"
      ? `正在看「${DIMENSION_LABEL[replayFilter.dimension]}」相关问答 · ${visibleTurns.length} 轮`
      : replayFilter.kind === "jd"
        ? `正在看 ${replayFilter.id} 相关问答 · ${visibleTurns.length} 轮`
        : replayFilter.kind === "interviewer"
          ? `正在看 ${interviewerLabel(replayFilter.id)} 问的问答 · ${visibleTurns.length} 轮`
          : replayFilter.kind === "turn"
            ? "正在看这一题 · 1 轮"
            : replayFilter.kind === "weak"
              ? `正在看需要再练的问答 · ${visibleTurns.length} 轮`
              : `共 ${report.turns.length} 轮 · 点击题目展开原话`;

  const replayEmptyText =
    replayFilter.kind === "dimension"
      ? `这场没有以“${DIMENSION_LABEL[replayFilter.dimension]}”评价的问答，可以切换其他维度或查看全部。`
      : replayFilter.kind === "jd"
        ? `这场没有和 ${replayFilter.id} 这条岗位要求对应的问答，回上面的匹配区看其他依据。`
        : replayFilter.kind === "interviewer"
          ? `这场没有 ${interviewerLabel(replayFilter.id)} 问的问答。`
          : replayFilter.kind === "turn"
            ? "没有找到这一题的回放。"
            : replayFilter.kind === "weak"
              ? "这场没有需要再练的问答。"
              : "还没有可回放的问答。完成至少一轮面试后，这里会显示问题和回答。";

  return (
    <div className="m7-report" data-pressure={pressure} ref={rootRef}>
      <nav className="m7-nav" aria-label="报告章节">
        <div>
          <a href="#m7-overview">结论</a>
          <a href="#m7-focus">三处危险</a>
          <a href="#m7-next">下一场</a>
          {report.turns.length ? <a href="#m7-interviewers">面试官</a> : null}
          <button type="button" onClick={() => openDetailsAt("m7-details")}>完整复盘</button>
        </div>
        <span title={PRESSURE_HINT[pressure]}>{PRESSURE_LABEL[pressure]}</span>
      </nav>

      <section className="m7-hero m7-reveal" id="m7-overview" aria-labelledby="m7-overview-title">
        <div className="m7-hero__content">
          <p className="m7-hero__eyebrow">面试复盘 · 3 分钟看完</p>
          <h1 id="m7-overview-title">{report.verdict || "这场还没有形成结论。先完成几轮问答。"}</h1>
          <p className="m7-hero__reading">{radarReading}</p>
          <div className="m7-hero__insights">
            <div>
              <span>{singleCovered ? "唯一有问答" : "当前最稳"}</span>
              {coveredRanked.length ? (
                <strong>{DIMENSION_LABEL[strongest]}<small>{report.radar[strongest].toFixed(1)} / 5</small></strong>
              ) : (
                <strong>等待面试数据</strong>
              )}
            </div>
            <div>
              <span>{singleCovered ? "下一场补测" : "最拖后腿"}</span>
              {singleCovered && uncoveredDimensions[0] ? (
                <strong>{DIMENSION_LABEL[uncoveredDimensions[0]]}<small>这场没问到</small></strong>
              ) : hasDimensionInsight ? (
                <strong>{DIMENSION_LABEL[weakest]}<small>{report.radar[weakest].toFixed(1)} / 5</small></strong>
              ) : (
                <strong>完成问答后生成</strong>
              )}
            </div>
          </div>
          {hasFollowUpInsight ? (
            <p className="m7-hero__note">
              有 <strong>{followUpTurns.length} 轮</strong>回答让面试官还想继续问
              {topInterviewer ? (
                <>，追问最多的是<strong>{topInterviewer.name}</strong>（{topInterviewer.followUps} 次）</>
              ) : null}
              ；问题集中在<strong>「{DIMENSION_LABEL[followUpHotspot.dimension]}」</strong>。下一场先把这几题的答案练顺。
            </p>
          ) : null}
          <div className="m7-hero__actions">
            <a className="m7-hero__primary" href="#m7-focus">先看三处危险</a>
            <a href="#m7-next">下一场只做三件事</a>
          </div>
        </div>
        <div className="m7-score-card">
          <div className="m7-score-ring">
            <svg viewBox="0 0 140 140" role="img" aria-label={`这场得分 ${report.offerIndex} 分，满分 100 分`}>
              <circle className="m7-score-ring__track" cx="70" cy="70" r="58" pathLength="100" />
              <circle
                className="m7-score-ring__value"
                cx="70"
                cy="70"
                r="58"
                pathLength="100"
                strokeDasharray={`${Math.min(100, Math.max(0, offerDisplay))} 100`}
              />
            </svg>
            <div>
              <strong>{offerDisplay}</strong>
              <span>这场得分</span>
            </div>
          </div>
          <p>{report.turns.length} 轮问答 · {PRESSURE_LABEL[pressure]}</p>
          <small>综合分，不是录取承诺</small>
        </div>
        <span className="m7-hero__flow" aria-hidden="true" />
      </section>

      <div className="m7-summary-strip" aria-label="这场关键数据">
        <div><strong>{report.turns.length}</strong><span>轮问答</span></div>
        <div><strong>{exposedCount}</strong><span>条表述被问穿</span></div>
        <div><strong>{missingCount}</strong><span>项要求对不上</span></div>
        <div><strong>{report.checklist.length}</strong><span>条下一场动作</span></div>
      </div>

      <section className="m7-section m7-reveal" id="m7-focus" aria-labelledby="m7-focus-title">
        <SectionHeading
          number="01"
          title={dangerCount >= 3 ? "三处最危险的地方" : dangerCount === 2 ? "两处最危险的地方" : "一处最危险的地方"}
          description="这些都是这场面试里最可能丢分的地方，每一处都写了下一场能直接用的说法。"
          id="m7-focus-title"
        />
        {dangerCount ? (
          <>
            <ol className="m7-danger-list">
              {primaryTurnEntry ? (
                <DangerCard
                  index="01"
                  label="最该重答的一题"
                  meta={`${primaryQuestion} · ${DIMENSION_LABEL[primaryTurnEntry.turn.evaluation!.dimension]} ${primaryTurnEntry.turn.evaluation!.score}/5${primaryTurnEntry.turn.evaluation!.shouldFollowUp ? " · 还会追问" : ""}`}
                  title={primaryTurnEntry.turn.question}
                  quote={primaryTurnEntry.turn.answer?.trim() ? { label: "你当时答", text: excerptText(primaryTurnEntry.turn.answer, 180) } : undefined}
                  why={primaryRootCause}
                  next={primaryAction?.text ?? "把这题按“背景、你做了什么、结果是多少”重讲一遍。"}
                  actionLabel="去回放这一题"
                  onAction={() => openReplay({ kind: "turn", id: primaryTurnEntry.turn.id })}
                />
              ) : null}
              {exposedClaim ? (
                <DangerCard
                  index="02"
                  label="简历上最该处理的一句"
                  meta={`${exposedClaim.sourceRef} · ${CLAIM_LABEL[exposedClaim.status]}`}
                  title={`「${exposedClaim.text}」`}
                  why={CLAIM_ADVICE[exposedClaim.status]}
                  next={pickActionForText(
                    `${exposedClaim.text} ${exposedClaim.sourceRef}`,
                    report.checklist,
                    "把这句话改成你能说出数字和过程的版本；改不出来就删掉。",
                  )}
                  actionLabel="看简历原句"
                  onAction={openEvidence}
                />
              ) : null}
              {missingRequirement ? (
                <DangerCard
                  index="03"
                  label="最对不上的一条岗位要求"
                  meta={`${missingRequirement.id} · ${MATCH_LABEL_PLAIN[missingRequirement.match]}`}
                  title={missingRequirement.text}
                  why={`${MATCH_ADVICE[missingRequirement.match]}${missingRequirement.evidence ? ` 这场判断：${missingRequirement.evidence}` : ""}`}
                  next={pickActionForText(
                    `${missingRequirement.text} ${missingRequirement.evidence ?? ""}`,
                    report.checklist,
                    "先讲一个最接近的实际经历；如果没有，就老实说没有，别硬编。",
                  )}
                  actionLabel="看对应回答"
                  onAction={openEvidence}
                />
              ) : null}
            </ol>
            {dangerCount > 1 ? <p className="m7-danger-note">{dangerNote}</p> : null}
          </>
        ) : (
          <div className="m7-empty-card">
            <EmptyState>这场的信息还不够。先完成更多问答，再来看先处理什么。</EmptyState>
          </div>
        )}
      </section>

      <section className="m7-section m7-reveal" id="m7-next" aria-labelledby="m7-next-title">
        <SectionHeading
          number="02"
          title="下一场只做三件事"
          description="从第一条开始，做完一条再看下一条。每条都能直接拿去练。"
          id="m7-next-title"
        />
        {report.checklist.length ? (
          <>
            {hasOnlyStrongTurns ? (
              <p className="m7-danger-note">
                这场没有低于 4 分的题。下面是通用检查项，不是针对你的弱项；时间紧可以先跳过。
              </p>
            ) : null}
            <ol className="m7-steps m7-steps--top3">
              {report.checklist.slice(0, 3).map((item, index) => {
                const source = actionSources[index];
                return (
                  <li key={`${index}-${item}`}>
                    <span>{String(index + 1).padStart(2, "0")}</span>
                    <div>
                      <p>{item}</p>
                      {source ? (
                        <button
                          type="button"
                          className="m7-steps__link"
                          onClick={() => openDetailsAt(source.anchor.replace("#", ""))}
                        >
                          {source.label} →
                        </button>
                      ) : (
                        <span className="m7-steps__note">通用建议，本场没有单独对应的一题</span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
            {report.checklist.length > 3 ? (
              <details className="m7-more-actions">
                <summary>还有 {report.checklist.length - 3} 条，展开看</summary>
                <ol>
                  {report.checklist.slice(3).map((item, index) => {
                    const source = actionSources[index + 3];
                    return (
                      <li key={`${index + 3}-${item}`}>
                        <span>{String(index + 4).padStart(2, "0")}</span>
                        <div>
                          <p>{item}</p>
                          {source ? (
                            <button
                              type="button"
                              className="m7-steps__link"
                              onClick={() => openDetailsAt(source.anchor.replace("#", ""))}
                            >
                              {source.label} →
                            </button>
                          ) : (
                            <span className="m7-steps__note">通用建议，本场没有单独对应的一题</span>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </details>
            ) : null}
            <div className="m7-next-actions">
              <button type="button" onClick={() => openReplay({ kind: "weak" })}>去回放这三题 →</button>
              <button type="button" onClick={() => openDetailsAt("m7-details")}>看完整复盘</button>
            </div>
          </>
        ) : (
          <div className="m7-empty-card">
            <EmptyState>这场还没有生成补强建议。</EmptyState>
          </div>
        )}
      </section>

      {report.turns.length ? (
        <section
          className="m7-section m7-reveal"
          id="m7-interviewers"
          aria-labelledby="m7-interviewers-title"
        >
          <div className="m7-section-heading">
            <p className="m7-section-heading__kicker">03</p>
            <h2 id="m7-interviewers-title">这场谁在问你</h2>
            <p>按面试官分开看：谁追问得最多，哪一问最卡，下一轮先改哪句。</p>
          </div>
          <div className="m7-interviewer-grid">
            {interviewerGroups.map((group) => {
              const hardest = group.worst;
              const evaluation = hardest?.turn.evaluation ?? null;
              const nextAction = hardest
                ? pickActionForText(hardest.turn.question, report.checklist, "")
                : "";
              const followUpLine = evaluation?.followUpQuestion?.trim() ?? "";

              return (
                <article key={group.id} className="m7-interviewer-card">
                  <header className="m7-interviewer-card__head">
                    <span className="m7-interviewer-card__avatar" aria-hidden="true">
                      {group.name.slice(0, 1)}
                    </span>
                    <div>
                      <h3>{group.name}</h3>
                      <p>
                        {group.turnCount} 轮提问 · 追问 {group.followUps} 次
                      </p>
                    </div>
                    <span className="m7-interviewer-card__chain">
                      {group.longestChain > 1 ? `连续问了 ${group.longestChain} 轮` : "没有追问"}
                    </span>
                  </header>

                  <dl className="m7-interviewer-card__stats">
                    <div>
                      <dt>平均分</dt>
                      <dd>{group.average === null ? "—" : group.average.toFixed(1)}</dd>
                    </div>
                    <div>
                      <dt>最低一问</dt>
                      <dd>{group.lowest === null ? "—" : group.lowest}</dd>
                    </div>
                    <div>
                      <dt>追问</dt>
                      <dd>{group.followUps}</dd>
                    </div>
                  </dl>

                  {hardest && evaluation ? (
                    <>
                      <blockquote className="m7-interviewer-card__quote">
                        <span>
                          最卡的一问 · {DIMENSION_LABEL[evaluation.dimension]} {evaluation.score} 分
                        </span>
                        {hardest.turn.question}
                      </blockquote>
                      {evaluation.tags.length ? (
                        <p className="m7-interviewer-card__tags">
                          {evaluation.tags.map((tag) => (
                            <span key={tag}>{tag}</span>
                          ))}
                        </p>
                      ) : null}
                    </>
                  ) : (
                    <p className="m7-interviewer-card__quote">这场没有留下评分，暂时看不出他卡在哪。</p>
                  )}

                  {nextAction ? (
                    <p className="m7-interviewer-card__next">
                      <strong>下一轮先改：</strong>
                      {nextAction}
                    </p>
                  ) : null}
                  {followUpLine ? (
                    <p className="m7-interviewer-card__next">
                      <strong>他还会追问：</strong>
                      {followUpLine}
                    </p>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => openReplay({ kind: "interviewer", id: group.id })}
                  >
                    只看他问的 {group.turnCount} 轮 →
                  </button>
                </article>
              );
            })}
          </div>
        </section>
      ) : null}

      <section className="m7-section m7-reveal" id="m7-details" aria-labelledby="m7-details-title">
        <div className="m7-details-head">
          <div>
            <p className="m7-section-heading__kicker">04</p>
            <h2 id="m7-details-title">完整复盘</h2>
            <p>能力图、简历风险、岗位匹配、逐题原话都在这里。前面没看完的，从这里补。</p>
          </div>
          <button
            type="button"
            aria-expanded={detailsOpen}
            aria-controls="m7-details-body"
            onClick={() => setDetailsOpen((open) => !open)}
          >
            {detailsOpen ? "收起" : "展开"}
          </button>
        </div>
        {detailsOpen ? (
          <div className="m7-details-body" id="m7-details-body">
            <section className="m7-detail-section" id="m7-evidence" aria-labelledby="m7-evidence-title">
              <div className="m7-detail-heading">
                <h3 id="m7-evidence-title">能力和证据</h3>
                <p>先看五项能力，再看简历和岗位要求里哪些话有证据、哪些还要补。</p>
              </div>
              <div className="m7-capability-card">
          <div className="m7-radar-wrap">
            <RadarChart data={report.radar} />
          </div>
          <div className="m7-dimension-list">
            <div className="m7-dimension-list__head"><span>能力项 / 这场表现</span><span>得分 / 5</span></div>
            {DIMENSIONS.map((dimension) => {
              const score = report.radar[dimension];
              const tone = scoreTone(score);
              const stats = dimensionStats[dimension];
              return (
                <button
                  className="m7-dimension"
                  type="button"
                  key={dimension}
                  aria-pressed={replayFilter.kind === "dimension" && replayFilter.dimension === dimension}
                  onClick={() => toggleDimension(dimension)}
                  title={`查看${DIMENSION_LABEL[dimension]}相关问答`}
                >
                  <div>
                    <span className="m7-dimension__name">
                      {DIMENSION_LABEL[dimension]}
                      <small>
                        {stats.count
                          ? `这场 ${stats.count} 轮 · 被追问 ${stats.followUps} 次`
                          : "这场没问到"}
                      </small>
                    </span>
                    <strong>{score.toFixed(1)}</strong>
                  </div>
                  <div className="m7-dimension__track" aria-hidden="true">
                    <span className={`m7-bg--${tone}`} style={{ width: `${Math.min(100, Math.max(0, score * 20))}%` }} />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
        <p className="m7-capability-hint">
          {uncoveredDimensions.length && report.turns.length ? (
            <>
              这场没单独问到{uncoveredDimensions.map((dimension) => `「${DIMENSION_LABEL[dimension]}」`).join("、")}，
              分数只代表这一场，下一场专门补一题。点一项，看相关问答。
            </>
          ) : (
            "点一项，看相关问答；分数不是凭空来的。"
          )}
        </p>
        {report.turns.length ? (
          <p className="m7-capability-hint m7-capability-hint--method">
            分数按本场实际问到的轮次汇总；同一项被追问越多，那一串回答占比越大。
          </p>
        ) : null}
      <div className="m7-evidence-grid">
          <article className="m7-evidence-panel">
            <div className="m7-panel-title">
              <h3>简历里哪些话有风险</h3>
              <span>{report.riskyClaims.length} 条</span>
            </div>
            {report.riskyClaims.length ? (
              <ul className="m7-claim-list">
                {report.riskyClaims.map((claim) => (
                  <li key={`${claim.sourceRef}-${claim.text}`}>
                    <span className={`m7-tag m7-tag--${CLAIM_TONE[claim.status]}`}>{CLAIM_LABEL[claim.status]}</span>
                    <p>「{claim.text}」</p>
                    <small>{claim.sourceRef}</small>
                    <p className="m7-advice">{CLAIM_ADVICE[claim.status]}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState>这场没有可核对的简历风险表述；这不等于简历没有问题。</EmptyState>
            )}
          </article>

          <article className="m7-evidence-panel">
            <div className="m7-panel-title">
              <h3>岗位要求对上了多少</h3>
              <span>{report.jdMatches.length} 条</span>
            </div>
            {report.jdMatches.length ? (
              <>
                <div className="m7-match-summary" aria-label={`对得上 ${fullCount} 项，只差一点 ${weakCount} 项，对不上 ${missingCount} 项`}>
                  <span className="m7-text--ok">对得上 {fullCount}</span>
                  <span className="m7-text--warn">只差一点 {weakCount}</span>
                  <span className="m7-text--danger">对不上 {missingCount}</span>
                </div>
                <ul className="m7-jd-list">
                  {report.jdMatches.map((requirement) => {
                    const relatedCount = indexedTurns.filter(
                      ({ turn }) => turn.jdRef?.trim() === requirement.id,
                    ).length;
                    return (
                      <li key={requirement.id}>
                        <div className="m7-jd-list__top">
                          <span>{requirement.id}</span>
                          <span className={`m7-tag m7-tag--${MATCH_TONE[requirement.match]}`}>{MATCH_LABEL_PLAIN[requirement.match]}</span>
                        </div>
                        <p>{requirement.text}</p>
                        {requirement.evidence ? <small>{requirement.evidence}</small> : null}
                        <p className="m7-advice">{MATCH_ADVICE[requirement.match]}</p>
                        {relatedCount ? (
                          <button
                            className="m7-inline-link"
                            type="button"
                            onClick={() => openReplay({ kind: "jd", id: requirement.id })}
                          >
                            这场问到 {relatedCount} 轮，看原话 →
                          </button>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </>
            ) : (
              <EmptyState>这场没有可对照的岗位要求。</EmptyState>
            )}
          </article>
              </div>
            </section>

            <section className="m7-detail-section" id="m7-replay" aria-labelledby="m7-replay-title">
              <div className="m7-detail-heading">
                <h3 id="m7-replay-title">逐题原话</h3>
                <p>先看需要再练的题，再对照面试官的追问，找到自己的回答习惯。</p>
              </div>
              <div className="m7-replay-toolbar">
          <span>{replayStatus}</span>
          <div className="m7-replay-toolbar__actions">
            {practiceTurnCount ? (
              <button
                type="button"
                aria-pressed={replayFilter.kind === "weak"}
                onClick={() => (replayFilter.kind === "weak" ? clearReplayFilter() : openReplay({ kind: "weak" }))}
              >
                只看需要再练的 {practiceTurnCount} 轮
              </button>
            ) : null}
            {replayFilter.kind !== "all" ? (
              <button type="button" onClick={clearReplayFilter}>查看全部 {report.turns.length} 轮</button>
            ) : null}
          </div>
        </div>
        {visibleTurns.length ? (
          <div className="m7-turn-list">
            {visibleTurns.map(({ turn, questionIndex }) => {
              const flag = turnFlag(turn);
              return (
                <details
                  key={turn.id}
                  open={replayFilter.kind !== "all" || questionIndex === 0}
                >
                  <summary>
                    <span className="m7-turn-list__number">Q{String(questionIndex + 1).padStart(2, "0")}</span>
                    <div>
                      <span className="m7-turn-list__meta">
                        {interviewerLabel(turn.interviewerId)}
                        {turn.evaluation ? ` · ${DIMENSION_LABEL[turn.evaluation.dimension]}` : ""}
                        {flag ? (
                          <span className={`m7-turn-flag m7-turn-flag--${flag.tone}`}>{flag.label}</span>
                        ) : null}
                      </span>
                      <h3>{turn.question}</h3>
                    </div>
                    {turn.evaluation ? (
                      <span className={`m7-turn-score m7-text--${scoreTone(turn.evaluation.score)}`}>{turn.evaluation.score}<small>/5</small></span>
                    ) : (
                      <span className="m7-turn-list__pending">待评分</span>
                    )}
                    <span className="m7-turn-list__toggle" aria-hidden="true">+</span>
                  </summary>
                  <div className="m7-turn-content">
                    {turn.jdRef || turn.resumeRef ? (
                      <div className="m7-turn-content__refs">
                        {turn.jdRef ? <span>岗位要求：{turn.jdRef}</span> : null}
                        {turn.resumeRef ? <span>简历位置：{turn.resumeRef}</span> : null}
                      </div>
                    ) : null}
                    <div className="m7-answer">
                      <span>你的原话</span>
                      <p>{turn.answer?.trim() ? turn.answer : "本轮没有记录到回答。"}</p>
                    </div>
                    {turn.evaluation ? (
                      <div className="m7-evaluation">
                        <div className="m7-evaluation__head">
                          <span>这场评价</span>
                          <strong className={`m7-text--${scoreTone(turn.evaluation.score)}`}>
                            {turn.evaluation.score}/5
                          </strong>
                        </div>
                        <div className="m7-evaluation__tags">
                          {turn.evaluation.tags.map((tag, tagIndex) => (
                            <span className="m7-tag m7-tag--neutral" key={`${tagIndex}-${tag}`}>{tag}</span>
                          ))}
                        </div>
                        {turn.evaluation.shouldFollowUp ? (
                          <div className="m7-followup">
                            <span>面试官还想继续问</span>
                            <p>
                              {turn.evaluation.followUpQuestion ??
                                "这场标记了继续追问，但没有记录具体问题。"}
                            </p>
                            <small>下一场准备时，先把这一问回答完整，再回到原题。</small>
                          </div>
                        ) : turn.evaluation.followUpQuestion ? (
                          <p className="m7-evaluation__next">
                            <strong>下一问：</strong>{turn.evaluation.followUpQuestion}
                          </p>
                        ) : null}
                      </div>
                    ) : (
                      <p className="m7-turn-content__pending">这题还没生成评价。</p>
                    )}
                  </div>
                </details>
              );
            })}
          </div>
        ) : (
          <div className="m7-empty-card">
            <EmptyState>{replayEmptyText}</EmptyState>
          </div>
        )}
            </section>
          </div>
        ) : null}
      </section>

      <footer className="m7-footer">
        <span>面试压力测试舱 · 这场复盘</span>
        <a href="#m7-overview">回到报告顶部 ↑</a>
      </footer>
    </div>
  );
}