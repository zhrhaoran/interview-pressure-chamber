import { useState } from "react";
import type { Chamber } from "../useChamber";
import {
  DIMENSION_LABEL,
  DIMENSIONS,
  MATCH_LABEL,
  PRESSURE_LABEL,
  type Dimension,
  type JDRequirement,
  type RiskyClaim,
} from "../types";
import { Radar } from "../components/Radar";
import { buildHandbookMarkdown } from "../api/handbook";
import { download, downloadBlob } from "../api/download";
import { buildShareCardData, getShareCardRenderer } from "../api/share";
import { Button, Label, ScoreDial, SectionTitle, Tag } from "../components/ui";

const MATCH_TONE: Record<JDRequirement["match"], "ok" | "warn" | "danger"> = {
  full: "ok",
  weak: "warn",
  missing: "danger",
};

export function Debrief({ chamber }: { chamber: Chamber }) {
  const report = chamber.report;
  const [sharing, setSharing] = useState(false);
  const [shareError, setShareError] = useState("");
  if (!report) return null;

  const shareCard = getShareCardRenderer();

  const makeShareCard = async () => {
    if (!shareCard) return;
    setSharing(true);
    setShareError("");
    try {
      const png = await shareCard(buildShareCardData(report, chamber.pressure));
      downloadBlob(`面试压力测试舱-${report.offerIndex}.png`, png);
    } catch (err) {
      setShareError(err instanceof Error ? err.message : "分享卡没生成出来");
    } finally {
      setSharing(false);
    }
  };

  const index = report.offerIndex;
  const lowestPatience = chamber.interviewers.length
    ? Math.min(...chamber.interviewers.map((p) => p.patience))
    : null;
  const band = index >= 70 ? "text-ok" : index >= 45 ? "text-warn" : "text-danger";
  const segments = 50;
  const lit = Math.round((index / 100) * segments);
  const litColor = index >= 70 ? "bg-ok" : index >= 45 ? "bg-warn" : "bg-danger";

  return (
    <div className="mx-auto max-w-[1220px] px-4 pb-28 pt-8 sm:px-6">
      <section className="grid items-center gap-8 border-b border-rule pb-8 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
        <div>
          <Label>Offer 指数</Label>
          <div className="mt-1 flex items-end gap-3">
            <span className={`chamber-readout text-[92px] sm:text-[104px] ${band}`}>{index}</span>
            <span className="chamber-label pb-3">/ 100</span>
          </div>
          <div className="mt-2 flex gap-px" aria-hidden>
            {Array.from({ length: segments }, (_, i) => (
              <span
                key={i}
                className={`h-2 flex-1 ${i < lit ? litColor : "bg-rule"}`}
              />
            ))}
          </div>
          <p className="mt-2 text-[12px] leading-5 text-faint">
            {report.turns.length} 轮问答 · {PRESSURE_LABEL[chamber.pressure]}
            {lowestPatience !== null ? ` · 耐心值最低 ${lowestPatience}` : ""}
          </p>
        </div>

        <div>
          <h1 className="max-w-[34ch] text-[24px] leading-[1.45] font-bold tracking-tight sm:text-[28px]">
            {report.verdict}
          </h1>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button variant="primary" onClick={chamber.restart}>
              再进一次舱
            </Button>
            <Button
              onClick={() =>
                download("备战手册.md", buildHandbookMarkdown(report))
              }
            >
              下载备战手册
            </Button>
            <Button
              disabled={!shareCard || sharing}
              onClick={makeShareCard}
              title={
                shareCard
                  ? "按 ShareCardData 生成 1080×1440 PNG"
                  : "M9 renderShareCard 由报告模块（feature/report）提供，合入后即可用"
              }
            >
              {sharing ? "生成中" : "生成分享卡"}
            </Button>
          </div>
          {shareError ? (
            <p className="mt-2 text-[12px] leading-5 text-danger">{shareError}</p>
          ) : null}
        </div>
      </section>

      <div className="mt-8 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="chamber-panel p-4">
          <SectionTitle aside={<span className="chamber-label">0 - 5</span>}>五维读数</SectionTitle>
          <div className="mt-2 flex flex-col items-center gap-3 sm:flex-row sm:items-start sm:gap-6">
            <Radar data={report.radar} />
            <ul className="w-full min-w-0 flex-1 divide-y divide-rule">
              {DIMENSIONS.map((d: Dimension) => (
                <li key={d} className="flex items-center justify-between gap-3 py-2">
                  <span className="text-[13px]">{DIMENSION_LABEL[d]}</span>
                  <ScoreDial score={report.radar[d]} />
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="chamber-panel p-4">
          <SectionTitle aside={<span className="chamber-label">注水探测器</span>}>
            简历里那些量化表述后来怎么样了
          </SectionTitle>
          <ul className="mt-1 divide-y divide-rule">
            {report.riskyClaims.map((claim: RiskyClaim) => (
              <li key={claim.text} className="py-3">
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 text-[14px] font-bold leading-6">「{claim.text}」</p>
                  <ClaimTag status={claim.status} />
                </div>
                <p className="mt-0.5 text-[12px] leading-5 text-faint">{claim.sourceRef}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="chamber-panel mt-5 p-4">
        <SectionTitle aside={<span className="chamber-label">逐条回简历找证据</span>}>
          JD 匹配度
        </SectionTitle>
        <ul className="mt-1 divide-y divide-rule">
          {report.jdMatches.map((req) => (
            <li key={req.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2.5">
              <span className="chamber-label w-12 shrink-0">{req.id}</span>
              <span className="min-w-0 flex-1 text-[13px] leading-6">{req.text}</span>
              <Tag tone={MATCH_TONE[req.match]}>{MATCH_LABEL[req.match]}</Tag>
              {req.evidence ? (
                <p className="w-full pl-15 text-[12px] leading-5 text-faint">{req.evidence}</p>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="chamber-panel riveted p-4">
          <SectionTitle aside={<span className="chamber-label">{report.checklist.length} 项</span>}>
            赛前补强清单
          </SectionTitle>
          <ol className="mt-3 space-y-3">
            {report.checklist.map((item, i) => (
              <li key={i} className="flex gap-3 text-[13px] leading-[1.7]">
                <span className="chamber-label shrink-0 pt-0.5">{String(i + 1).padStart(2, "0")}</span>
                <span className="text-dim">{item}</span>
              </li>
            ))}
          </ol>
        </div>

        <div className="chamber-panel p-4">
          <SectionTitle aside={<span className="chamber-label">{report.turns.length} 轮</span>}>
            问答回放
          </SectionTitle>
          <ol className="mt-1 divide-y divide-rule">
            {report.turns.map((turn) => (
              <li key={turn.id} className="py-3">
                <p className="text-[13px] leading-6 text-ink">{turn.question}</p>
                <p className="mt-1 text-[13px] leading-6 text-dim">答：{turn.answer}</p>
                {turn.evaluation ? (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <span className="chamber-label mr-1">
                      {DIMENSION_LABEL[turn.evaluation.dimension]}
                    </span>
                    <Tag
                      tone={
                        turn.evaluation.score >= 4
                          ? "ok"
                          : turn.evaluation.score >= 3
                            ? "warn"
                            : "danger"
                      }
                    >
                      {turn.evaluation.score}/5
                    </Tag>
                    {turn.evaluation.tags.map((t, i) => (
                      <Tag key={`${t}-${i}`}>{t}</Tag>
                    ))}
                  </div>
                ) : null}
              </li>
            ))}
          </ol>
        </div>
      </section>
    </div>
  );
}

function ClaimTag({ status }: { status: RiskyClaim["status"] }) {
  if (status === "exposed") return <Tag tone="danger">已被问穿</Tag>;
  if (status === "verified") return <Tag tone="ok">站住了</Tag>;
  return <Tag tone="neutral">这场没问到</Tag>;
}
