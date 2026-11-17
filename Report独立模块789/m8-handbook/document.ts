import {
  DIMENSIONS,
  DIMENSION_LABEL,
  type Dimension,
  type JDRequirement,
  type ReportData,
  type RiskyClaim,
} from "../../src/types";
import { interviewerLabel } from "../interviewer-label";

type ReportTurn = ReportData["turns"][number];

interface RunOptions {
  bold?: boolean;
  color?: string;
  size?: number;
}

interface ParagraphOptions {
  style?: string;
  align?: "left" | "center" | "right";
  before?: number;
  after?: number;
  line?: number;
  shading?: string;
  indent?: number;
  border?: "left" | "bottom";
  keepNext?: boolean;
}

interface Cell {
  text: string;
  bold?: boolean;
  color?: string;
  fill?: string;
}

const XML_HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const COLOR = {
  ink: "1B2925",
  dark: "142129",
  dim: "64736C",
  faint: "89958F",
  accent: "EF7D45",
  rule: "DFE5E1",
  ok: "237255",
  warn: "9D5C25",
  danger: "AE4353",
  okFill: "EDF8F2",
  warnFill: "FFF7EC",
  dangerFill: "FFF1F3",
  neutralFill: "F4F6F5",
};

const CLAIM_LABEL: Record<RiskyClaim["status"], string> = {
  untested: "这场没问到",
  verified: "经住了追问",
  exposed: "被问穿了",
};

const CLAIM_COLOR: Record<RiskyClaim["status"], { color: string; fill: string }> = {
  untested: { color: COLOR.dim, fill: COLOR.neutralFill },
  verified: { color: COLOR.ok, fill: COLOR.okFill },
  exposed: { color: COLOR.danger, fill: COLOR.dangerFill },
};

const CLAIM_ACTION: Record<RiskyClaim["status"], string> = {
  exposed: "补细节，补不出来就从简历删掉。",
  verified: "保留，练成 30 秒能讲完。",
  untested: "先准备一句能展开的解释。",
};

const MATCH_COLOR: Record<JDRequirement["match"], { color: string; fill: string }> = {
  full: { color: COLOR.ok, fill: COLOR.okFill },
  weak: { color: COLOR.warn, fill: COLOR.warnFill },
  missing: { color: COLOR.danger, fill: COLOR.dangerFill },
};

const MATCH_LABEL: Record<JDRequirement["match"], string> = {
  full: "对得上",
  weak: "只差一点",
  missing: "对不上",
};

const MATCH_ACTION: Record<JDRequirement["match"], string> = {
  full: "面试时主动讲，别等追问。",
  weak: "补一个数字、场景或结果。",
  missing: "没做过就说没做过，再讲最接近的一次经历。",
};

function cleanText(value: string) {
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
}

function escapeXml(value: string) {
  return cleanText(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function textXml(value: string) {
  return cleanText(value)
    .split(/\r?\n/)
    .map((line, index) => `${index ? "<w:br/>" : ""}<w:t xml:space="preserve">${escapeXml(line)}</w:t>`)
    .join("");
}

function run(value: string, options: RunOptions = {}) {
  const properties = [
    options.bold ? "<w:b/>" : "",
    options.color ? `<w:color w:val="${options.color}"/>` : "",
    options.size ? `<w:sz w:val="${options.size}"/><w:szCs w:val="${options.size}"/>` : "",
  ].join("");
  return `<w:r>${properties ? `<w:rPr>${properties}</w:rPr>` : ""}${textXml(value)}</w:r>`;
}

function paragraph(content: string, options: ParagraphOptions = {}) {
  const properties: string[] = [];
  if (options.style) properties.push(`<w:pStyle w:val="${options.style}"/>`);
  if (options.keepNext) properties.push("<w:keepNext/>");
  const spacing: string[] = [];
  if (options.before !== undefined) spacing.push(`w:before="${options.before}"`);
  if (options.after !== undefined) spacing.push(`w:after="${options.after}"`);
  if (options.line !== undefined) spacing.push(`w:line="${options.line}" w:lineRule="auto"`);
  if (spacing.length) properties.push(`<w:spacing ${spacing.join(" ")}/>`);
  if (options.align) properties.push(`<w:jc w:val="${options.align}"/>`);
  if (options.indent !== undefined) properties.push(`<w:ind w:left="${options.indent}"/>`);
  if (options.shading) {
    properties.push(`<w:shd w:val="clear" w:color="auto" w:fill="${options.shading}"/>`);
  }
  if (options.border === "left") {
    properties.push(`<w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="${COLOR.accent}"/></w:pBdr>`);
  }
  if (options.border === "bottom") {
    properties.push(`<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="4" w:color="${COLOR.rule}"/></w:pBdr>`);
  }
  return `<w:p>${properties.length ? `<w:pPr>${properties.join("")}</w:pPr>` : ""}${content}</w:p>`;
}

function heading1(text: string) {
  return paragraph(run(text), { style: "Heading1" });
}

function heading2(text: string) {
  return paragraph(run(text), { style: "Heading2" });
}

function quote(text: string, options: ParagraphOptions = {}) {
  return paragraph(run(text), { style: "Quote", ...options });
}

function pageBreak() {
  return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
}

function separator() {
  return paragraph("", { border: "bottom", after: 180 });
}

function cellXml(cell: Cell, width: number) {
  const properties = [
    `<w:tcW w:w="${width}" w:type="dxa"/>`,
    cell.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${cell.fill}"/>` : "",
    '<w:vAlign w:val="top"/>',
  ].join("");
  const content = cell.text
    ? run(cell.text, { bold: cell.bold, color: cell.color, size: 19 })
    : "";
  return `<w:tc><w:tcPr>${properties}</w:tcPr>${paragraph(content, { after: 0, line: 270 })}</w:tc>`;
}

function rowXml(cells: Cell[], widths: number[], header = false) {
  const headerProperties = header ? "<w:trPr><w:tblHeader/></w:trPr>" : "";
  return `<w:tr>${headerProperties}${widths
    .map((width, index) => cellXml(cells[index] ?? { text: "" }, width))
    .join("")}</w:tr>`;
}

function table(headers: Cell[], rows: Cell[][], widths: number[]) {
  const totalWidth = widths.reduce((sum, width) => sum + width, 0);
  const grid = widths.map((width) => `<w:gridCol w:w="${width}"/>`).join("");
  const headerRow = headers.length
    ? rowXml(
        headers.map((header) => ({ ...header, bold: true, color: "FFFFFF", fill: COLOR.dark })),
        widths,
        true,
      )
    : "";
  const bodyRows = rows.map((row) => rowXml(row, widths)).join("");
  const borders = ["top", "left", "bottom", "right", "insideH", "insideV"]
    .map((side) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="${COLOR.rule}"/>`)
    .join("");
  return `<w:tbl>
    <w:tblPr>
      <w:tblW w:w="${totalWidth}" w:type="dxa"/>
      <w:tblLayout w:type="fixed"/>
      <w:tblBorders>${borders}</w:tblBorders>
      <w:tblCellMar>
        <w:top w:w="100" w:type="dxa"/>
        <w:left w:w="120" w:type="dxa"/>
        <w:bottom w:w="100" w:type="dxa"/>
        <w:right w:w="120" w:type="dxa"/>
      </w:tblCellMar>
    </w:tblPr>
    <w:tblGrid>${grid}</w:tblGrid>
    ${headerRow}${bodyRows}
  </w:tbl>${paragraph("", { after: 100 })}`;
}

function scoreColor(score: number) {
  if (score >= 4) return COLOR.ok;
  if (score >= 3) return COLOR.warn;
  return COLOR.danger;
}

function isPracticeTurn(turn: ReportTurn) {
  return Boolean(turn.evaluation && (turn.evaluation.score <= 3 || turn.evaluation.shouldFollowUp));
}

function practiceAction(turn: ReportTurn) {
  const evaluation = turn.evaluation;
  if (!evaluation) return "本轮尚未生成评价，先补上这题的回答。";
  if (evaluation.score <= 2) return "重新答一遍：先给结论，再补具体动作和可核验结果。";
  if (evaluation.shouldFollowUp) {
    return evaluation.followUpQuestion
      ? "先回答下一问，再回到原题重新组织答案。"
      : "这场标记为需要继续追问，先补一个能自证的细节。";
  }
  if (evaluation.score === 3) return "把回答压缩到 60 秒，补一个数字、场景或结果。";
  return "这题已经基本站住，面试前用 30 秒复述一遍，保持结构。";
}

interface CapabilityRow {
  dimension: Dimension;
  value: number;
  related: number;
  followUps: number;
}

function capabilityVerdict(row: CapabilityRow) {
  if (!row.related) {
    return row.value > 0.05 ? "没有单独一轮，分数看整场。" : "这场没问到，先别下结论。";
  }
  if (row.value < 3) return "最拖后腿，下一场重点补。";
  if (row.followUps) return "面试官追问过，还不算稳。";
  if (row.value < 4) return "能用，但还缺硬证据。";
  return "这场稳，保持就好。";
}

function coverXml(report: ReportData) {
  const exposedCount = report.riskyClaims.filter((claim) => claim.status === "exposed").length;
  const missingCount = report.jdMatches.filter((requirement) => requirement.match === "missing").length;
  const hasData = Boolean(
    report.turns.length ||
      report.checklist.length ||
      report.riskyClaims.length ||
      report.jdMatches.length ||
      (report.handbookItems?.length ?? 0) > 0,
  );
  const guideRows: Cell[][] = [
    [
      { text: "01", bold: true, color: COLOR.accent },
      { text: "哪儿丢分，为什么" },
    ],
    [
      { text: "02", bold: true, color: COLOR.accent },
      { text: "简历里会被追问的句子" },
    ],
    [
      { text: "03", bold: true, color: COLOR.accent },
      { text: "岗位要求对得上吗" },
    ],
    [
      { text: "04", bold: true, color: COLOR.accent },
      { text: "下一场先做什么" },
    ],
    [
      { text: "05", bold: true, color: COLOR.accent },
      { text: "逐题重练" },
    ],
  ];
  return [
    paragraph(run("INTERVIEW PREP HANDBOOK", { bold: true, color: COLOR.accent, size: 18 }), {
      after: 100,
    }),
    paragraph(run("面试备战手册"), { style: "Title" }),
    paragraph(
      run(
        hasData
          ? "这场哪儿丢分、为什么、下一场怎么改，一页一页写清楚。"
          : "这场面试的记录还不够，先完成一场完整面试，再生成手册。",
        { color: COLOR.dim, size: 22 },
      ),
      { after: 220 },
    ),
    paragraph(
      run(String(report.offerIndex), { bold: true, color: COLOR.dark, size: 72 }) +
        run("  / 100  OFFER INDEX", { color: COLOR.dim, size: 20 }),
      { after: 80 },
    ),
    paragraph(
      run(
        `${report.turns.length} 轮问答 · ${exposedCount} 条简历表述被问穿 · ${missingCount} 条岗位要求对不上 · ${report.checklist.length} 个动作`,
        { color: COLOR.dim, size: 20 },
      ),
      { after: 240 },
    ),
    paragraph(run("这场结论", { bold: true, color: COLOR.accent, size: 19 }), { after: 60 }),
    quote(report.verdict || "这场还没生成总结评语。"),
    hasData
      ? heading2("翻页顺序") +
        paragraph(run("先看「哪儿丢分」那一页，再按顺序往下补。", { color: COLOR.dim, size: 19 }), {
          after: 80,
        }) +
        table([], guideRows, [900, 8500])
      : paragraph(
          run("先完整走完一场面试，第 1 页才会出现具体问题和动作。", {
            color: COLOR.dim,
            size: 19,
          }),
          { after: 0 },
        ),
    pageBreak(),
  ].join("");
}

function quickPageXml(report: ReportData) {
  if (!report.turns.length && !report.riskyClaims.length && !report.jdMatches.length && !report.checklist.length) {
    return [
      heading1("01 · 哪儿丢分，为什么"),
      paragraph(
        run("这场没有足够的问答记录，暂时看不出哪儿丢分。先完整走完一场面试，再导出新的手册。", {
          color: COLOR.dim,
          size: 20,
        }),
        { after: 0 },
      ),
    ].join("");
  }

  const evaluatedTurns = report.turns.filter((turn) => turn.evaluation);
  const lowestTurn = [...evaluatedTurns].sort(
    (a, b) =>
      a.evaluation!.score - b.evaluation!.score ||
      report.turns.indexOf(a) - report.turns.indexOf(b),
  )[0];
  const lowestIsUseful = Boolean(
    lowestTurn && (lowestTurn.evaluation!.score <= 3 || lowestTurn.evaluation!.shouldFollowUp),
  );
  const exposedClaim =
    report.riskyClaims.find((claim) => claim.status === "exposed") ??
    report.riskyClaims.find((claim) => claim.status === "untested");
  const missingRequirement =
    report.jdMatches.find((requirement) => requirement.match === "missing") ??
    report.jdMatches.find((requirement) => requirement.match === "weak");
  const problemRows: Cell[][] = [];

  if (lowestTurn && lowestIsUseful) {
    const evaluation = lowestTurn.evaluation!;
    const turnIndex = report.turns.indexOf(lowestTurn);
    const why = [
      `得分 ${evaluation.score}/5`,
      evaluation.tags.length ? `标签：${evaluation.tags.join(" / ")}` : "",
      evaluation.shouldFollowUp
        ? "面试官还想继续问"
        : evaluation.score <= 2
          ? "这场最低分"
          : "",
    ]
      .filter(Boolean)
      .join("；");
    problemRows.push([
      {
        text: `Q${String(turnIndex + 1).padStart(2, "0")} · ${
          DIMENSION_LABEL[evaluation.dimension]
        } ${evaluation.score}/5`,
        bold: true,
        color: scoreColor(evaluation.score),
      },
      { text: lowestTurn.question },
      { text: `${why}。`, color: COLOR.dim },
      {
        text: evaluation.followUpQuestion
          ? `按下一问重练：${evaluation.followUpQuestion}`
          : practiceAction(lowestTurn),
      },
    ]);
  }

  if (exposedClaim) {
    problemRows.push([
      {
        text: "简历",
        bold: true,
        color: exposedClaim.status === "exposed" ? COLOR.danger : COLOR.warn,
      },
      { text: `「${exposedClaim.text}」` },
      {
        text:
          exposedClaim.status === "exposed"
            ? `这场被追问后没有拿出证据。出处：${exposedClaim.sourceRef}。`
            : `这场没问到，但下一场很可能被问。出处：${exposedClaim.sourceRef}。`,
        color: COLOR.dim,
      },
      { text: CLAIM_ACTION[exposedClaim.status] },
    ]);
  }

  if (missingRequirement) {
    problemRows.push([
      {
        text: missingRequirement.id,
        bold: true,
        color: missingRequirement.match === "missing" ? COLOR.danger : COLOR.warn,
      },
      { text: missingRequirement.text },
      {
        text: missingRequirement.evidence
          ? `这场证据：${missingRequirement.evidence}`
          : "这场没有找到对应经历或数据。",
        color: COLOR.dim,
      },
      { text: MATCH_ACTION[missingRequirement.match] },
    ]);
  }

  const capabilityRows = DIMENSIONS.map((dimension) => {
    const related = report.turns.filter((turn) => turn.evaluation?.dimension === dimension);
    const raw = report.radar[dimension];
    return {
      dimension,
      value: Number.isFinite(raw) ? raw : 0,
      related: related.length,
      followUps: related.filter((turn) => turn.evaluation!.shouldFollowUp).length,
    };
  })
    .sort((a, b) => {
      const rank = (row: CapabilityRow) => (row.related ? 0 : row.value > 0.05 ? 1 : 2);
      return rank(a) - rank(b) || a.value - b.value;
    })
    .map((row) => [
      { text: DIMENSION_LABEL[row.dimension], bold: true },
      { text: row.value.toFixed(1), bold: true, color: scoreColor(row.value) },
      { text: row.related ? `${row.related} 轮` : "没有单独一轮" },
      { text: row.followUps ? `${row.followUps} 次` : "—" },
      { text: capabilityVerdict(row), color: row.related ? COLOR.ink : COLOR.dim },
    ]);

  return [
    heading1("01 · 哪儿丢分，为什么"),
    paragraph(
      run("先看下面这张表：哪儿不行、为什么、下一场怎么改。看完再往下翻证据和逐题细节。", {
        color: COLOR.dim,
        size: 20,
      }),
      { after: 100 },
    ),
    problemRows.length
      ? table(
          [
            { text: "位置" },
            { text: "哪儿不行" },
            { text: "为什么" },
            { text: "下一场怎么改" },
          ],
          problemRows,
          [1700, 2700, 2900, 2100],
        )
      : paragraph(
          run("这场没有明显丢分点，先按下面的清单保持状态。", {
            color: COLOR.dim,
            size: 20,
          }),
          { after: 100 },
        ),
    heading2("五项能力：按本场轮次汇总"),
    paragraph(
      run(
        "有单独问答的排在前面，分数从低到高；没单独问到的放在最后。分数按本场实际问到的轮次汇总，同一项被追问越多，那一串回答占比越大。",
        { color: COLOR.dim, size: 19 },
      ),
      { after: 80 },
    ),
    table(
      [
        { text: "能力" },
        { text: "得分" },
        { text: "这场问答" },
        { text: "被追问" },
        { text: "一句话判断" },
      ],
      capabilityRows,
      [2000, 900, 1900, 1300, 3300],
    ),
    report.checklist[0]
      ? paragraph(
          run("下一步：", { bold: true, color: COLOR.accent, size: 19 }) +
            run(`先做清单第 1 条——${report.checklist[0]}`, { size: 19 }),
          { before: 40, after: 0 },
        )
      : "",
  ].join("");
}

function claimsSectionXml(report: ReportData) {
  const rows = report.riskyClaims.map((claim) => [
    {
      text: CLAIM_LABEL[claim.status],
      bold: true,
      color: CLAIM_COLOR[claim.status].color,
      fill: CLAIM_COLOR[claim.status].fill,
    },
    { text: claim.text },
    { text: claim.sourceRef, color: COLOR.faint },
    { text: CLAIM_ACTION[claim.status] },
  ]);

  return [
    pageBreak(),
    heading1("02 · 简历里会被追问的句子"),
    paragraph(
      run(
        "先看「被问穿了」的，再看「这场没问到」的。每一行都给出原句和下一场的处理方式。",
        { color: COLOR.dim, size: 20 },
      ),
      { after: 120 },
    ),
    report.riskyClaims.length
      ? table(
          [
            { text: "结论" },
            { text: "简历原句" },
            { text: "在简历哪一行" },
            { text: "下一场怎么处理" },
          ],
          rows,
          [1200, 3600, 2100, 2500],
        )
      : paragraph(
          run("这场没有可核对的简历风险表述；这不等于简历没有问题。", {
            color: COLOR.faint,
            size: 20,
          }),
        ),
  ].join("");
}

function jdSectionXml(report: ReportData) {
  const rows = report.jdMatches.map((requirement) => [
    { text: requirement.id, color: COLOR.faint },
    {
      text: MATCH_LABEL[requirement.match],
      bold: true,
      color: MATCH_COLOR[requirement.match].color,
      fill: MATCH_COLOR[requirement.match].fill,
    },
    { text: requirement.text },
    {
      text: requirement.evidence ?? "这场没有找到对应证据。",
      color: requirement.evidence ? COLOR.ink : COLOR.faint,
    },
    { text: MATCH_ACTION[requirement.match] },
  ]);

  return [
    heading1("03 · 岗位要求对得上吗"),
    paragraph(
      run(
        "对得上的，面试时主动讲；只差一点的，补一个具体例子；完全没有的，准备一段诚实说明。",
        { color: COLOR.dim, size: 20 },
      ),
      { after: 120 },
    ),
    report.jdMatches.length
      ? table(
          [
            { text: "编号" },
            { text: "结论" },
            { text: "岗位要求" },
            { text: "这场证据" },
            { text: "下一场怎么做" },
          ],
          rows,
          [900, 1100, 3000, 2700, 1700],
        )
      : paragraph(run("这场没有可对照的岗位要求。", { color: COLOR.faint, size: 20 })),
  ].join("");
}

function checklistSectionXml(report: ReportData) {
  const evaluated = report.turns.filter((turn) => turn.evaluation);
  const hasOnlyStrongTurns =
    evaluated.length > 0 && evaluated.every((turn) => turn.evaluation!.score > 3);
  const items = report.checklist.map((item, index) => {
    const priority = index === 0;
    return paragraph(
      run(priority ? "先做  " : `${String(index + 1).padStart(2, "0")}  `, {
        bold: true,
        color: priority ? COLOR.accent : COLOR.faint,
        size: 19,
      }) + run(item, { bold: priority }),
      {
        indent: priority ? 0 : 280,
        after: 120,
        shading: priority ? "FFF1E8" : undefined,
      },
    );
  });

  return [
    heading1("04 · 下一场先做什么"),
    paragraph(
      run("从第一条开始做，做完一条再看下一条。", { color: COLOR.dim, size: 20 }),
      { after: 120 },
    ),
    hasOnlyStrongTurns && report.checklist.length
      ? paragraph(
          run("本场没有低于 4 分的题，以下清单是通用检查项，不代表本场表现差。", {
            color: COLOR.dim,
            size: 19,
          }),
          { after: 100 },
        )
      : "",
    report.checklist.length
      ? items.join("")
      : paragraph(run("这场还没有生成具体动作。", { color: COLOR.faint, size: 20 })),
  ].join("");
}

function turnsSectionXml(report: ReportData) {
  const handbookByTurn = new Map(
    (report.handbookItems ?? []).map((item) => [item.turnId, item]),
  );
  const handbookCount = report.turns.filter((turn) => handbookByTurn.has(turn.id)).length;
  const turnBlocks = report.turns.map((turn, index) => {
    const evaluation = turn.evaluation;
    const handbook = handbookByTurn.get(turn.id);
    const title = `Q${String(index + 1).padStart(2, "0")} · ${interviewerLabel(turn.interviewerId)}${
      evaluation ? ` · ${DIMENSION_LABEL[evaluation.dimension]} · ${evaluation.score}/5` : " · 待评价"
    }${isPracticeTurn(turn) ? " · 还要再练" : ""}`;
    const refs = [
      turn.jdRef ? `岗位要求：${turn.jdRef}` : "",
      turn.resumeRef ? `简历位置：${turn.resumeRef}` : "",
    ]
      .filter(Boolean)
      .join("  ·  ");

    const practice = evaluation ? practiceAction(turn) : "";
    return [
      heading2(title),
      paragraph(run(turn.question, { bold: true, size: 22 }), { after: 60, keepNext: true }),
      refs ? paragraph(run(refs, { color: COLOR.faint, size: 18 }), { after: 80, keepNext: true }) : "",
      paragraph(run("你的原话", { bold: true, color: COLOR.accent, size: 18 }), {
        after: 30,
        keepNext: true,
      }),
      quote(turn.answer?.trim() ? turn.answer : "本轮没有记录到回答。", { keepNext: true }),
      evaluation
        ? paragraph(
            run("这场评价：", { bold: true, size: 19 }) +
              run(evaluation.tags.length ? evaluation.tags.join(" / ") : "没有留下评价标签", {
                size: 19,
              }),
            { after: 60, keepNext: true },
          )
        : paragraph(run("这一轮还没有生成评价。", { color: COLOR.faint, size: 19 }), {
            after: 60,
            keepNext: true,
          }),
      evaluation?.shouldFollowUp
        ? paragraph(run("面试官还在追问", { bold: true, color: COLOR.accent, size: 19 }), {
            after: 30,
            keepNext: true,
          }) +
          quote(evaluation.followUpQuestion ?? "这场标记为继续追问，但没有记录具体问题。", {
            keepNext: true,
          })
        : evaluation?.followUpQuestion
          ? paragraph(run(`下一问：${evaluation.followUpQuestion}`, { size: 20 }), {
              after: 60,
              keepNext: true,
            })
          : "",
      handbook
        ? paragraph(run("理想答案骨架", { bold: true, color: COLOR.accent, size: 19 }), {
            after: 30,
            keepNext: true,
          }) +
          quote(handbook.idealAnswerOutline, { keepNext: Boolean(handbook.repairAdvice) }) +
          (handbook.repairAdvice?.trim()
            ? paragraph(
                run("修补建议：", { bold: true, size: 19 }) +
                  run(handbook.repairAdvice, { size: 19 }),
                { after: 100, keepNext: true },
              )
            : paragraph("", { after: 40 }))
        : "",
      evaluation
        ? paragraph(
            run("下一场怎么答：", { bold: true, size: 19 }) + run(practice, { size: 19 }),
            { after: 120 },
          )
        : "",
      separator(),
    ].join("");
  });

  const practiceCount = report.turns.filter(isPracticeTurn).length;
  const hasAnyData = Boolean(
    report.turns.length ||
      report.checklist.length ||
      report.riskyClaims.length ||
      report.jdMatches.length ||
      (report.handbookItems?.length ?? 0) > 0,
  );
  const firstStep = report.checklist[0]
    ? "今晚：做完清单第 1 条动作，其他按顺序推进。"
    : report.turns.length
      ? "今晚：先把最低分的一题重新答一遍，补上证据和结果。"
      : "今晚：先完整走完一场面试，再用本手册复盘。";
  const secondStep = practiceCount
    ? `面试前一小时：把标了「还要再练」的 ${practiceCount} 题重答一遍。`
    : report.turns.length
      ? "面试前一小时：把这场回答各复述一遍，保持原来的结构。"
      : "面试前一小时：准备一段 60 秒的自我介绍和项目介绍。";

  return [
    heading1("05 · 逐题重练"),
    paragraph(
      run(
        handbookCount
          ? `每题都保留你的原话和面试官的追问。标了「理想答案骨架」的 ${handbookCount} 题，照着骨架重说一遍，不背全文。`
          : "每题都保留你的原话和面试官的追问。照着把回答重新组织一遍，不背标准答案。",
        { color: COLOR.dim, size: 20 },
      ),
      { after: 100 },
    ),
    report.turns.length
      ? turnBlocks.join("")
      : paragraph(run("这场没有问答记录。", { color: COLOR.faint, size: 20 })),
    heading1("最后 · 进场前怎么用"),
    paragraph(
      run(
        hasAnyData
          ? "按这个顺序用，进场前不要临时背新内容。"
          : "这场的数据还不够，这本手册只能当参考。",
        { color: COLOR.dim, size: 20 },
      ),
      { after: 120 },
    ),
    paragraph(
      run("01  ", { bold: true, color: COLOR.accent, size: 19 }) + run(firstStep, { size: 20 }),
      { after: 90 },
    ),
    paragraph(
      run("02  ", { bold: true, color: COLOR.accent, size: 19 }) + run(secondStep, { size: 20 }),
      { after: 90 },
    ),
    paragraph(
      run("03  ", { bold: true, color: COLOR.accent, size: 19 }) +
        run(
          hasAnyData
            ? "进场前 5 分钟：只看「哪儿丢分」那一页，不要再背新内容。"
            : "先完成至少一轮完整面试，再导出新的手册。",
          { size: 20 },
        ),
      { after: 140 },
    ),
    paragraph(
      run(
        "说明：这份手册只用这场问答和复盘结果，没有补造经历，也没有额外评分。",
        { color: COLOR.dim, size: 19 },
      ),
      { shading: COLOR.neutralFill, after: 0 },
    ),
  ].join("");
}

export function buildDocumentXml(report: ReportData) {
  const body = [
    coverXml(report),
    quickPageXml(report),
    claimsSectionXml(report),
    jdSectionXml(report),
    checklistSectionXml(report),
    turnsSectionXml(report),
  ].join("");
  return `${XML_HEADER}
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${body}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;
}