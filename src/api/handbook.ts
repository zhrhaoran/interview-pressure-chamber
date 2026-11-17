import type { ReportData } from "../types";
import { DIMENSION_LABEL, MATCH_LABEL } from "../types";

/**
 * M8 exportHandbook 由报告模块（feature/report）提供 .docx 下载流。
 * 在它合入之前，UI 先用同一份 ReportData 导出一份 Markdown，
 * 保证「带走一份东西」这条路径是通的。
 */
export function buildHandbookMarkdown(report: ReportData): string {
  const lines: string[] = [];
  lines.push("# 备战手册", "");
  lines.push(`Offer 指数 ${report.offerIndex} / 100`, "");
  lines.push(`> ${report.verdict}`, "");

  lines.push("## 五维得分", "");
  for (const [key, value] of Object.entries(report.radar)) {
    lines.push(`- ${DIMENSION_LABEL[key as keyof typeof DIMENSION_LABEL] ?? key}：${value} / 5`);
  }

  lines.push("", "## 高危表述", "");
  for (const claim of report.riskyClaims) {
    const state =
      claim.status === "exposed" ? "已被问穿" : claim.status === "verified" ? "站住了" : "没问到";
    lines.push(`- 「${claim.text}」（${claim.sourceRef}）— ${state}`);
  }

  lines.push("", "## JD 匹配度", "");
  for (const req of report.jdMatches) {
    lines.push(`- ${MATCH_LABEL[req.match]}｜${req.text}${req.evidence ? `｜${req.evidence}` : ""}`);
  }

  lines.push("", "## 赛前补强清单", "");
  report.checklist.forEach((item, i) => lines.push(`${i + 1}. ${item}`));

  // 答案骨架按 turnId 挂到对应那一轮，与报告模块的 .docx 排法保持一致。
  // M7 把 handbookItems 标成可选，实战后端不一定带回来。
  const skeleton = new Map((report.handbookItems ?? []).map((item) => [item.turnId, item]));

  lines.push("", "## 逐轮回放", "");
  report.turns.forEach((turn, i) => {
    lines.push(`### 第 ${i + 1} 轮`, "");
    lines.push(`问：${turn.question}`, "");
    if (turn.answer) lines.push(`答：${turn.answer}`, "");
    if (turn.evaluation) {
      lines.push(
        `评估：${DIMENSION_LABEL[turn.evaluation.dimension]} ${turn.evaluation.score}/5 · ${turn.evaluation.tags.join("、")}`,
        "",
      );
    }
    const item = skeleton.get(turn.id);
    if (item) {
      lines.push(`理想答案骨架：${item.idealAnswerOutline}`, "");
      if (item.repairAdvice) lines.push(`修补建议：${item.repairAdvice}`, "");
    }
  });

  return lines.join("\n");
}
