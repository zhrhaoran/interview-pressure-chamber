import type { PressureLevel, ReportData, ShareCardData } from "../types";
import { DIMENSION_LABEL, PRESSURE_LABEL } from "../types";
import { ChamberError } from "./errors";

/**
 * M9 的入参 ShareCardData 没有任何接口直接返回，得由 UI 拼：
 *
 *   offerIndex / radar / verdict ← M7 finishSession 的 ReportData
 *   pressureLevel              ← M4 startInterview 的输入，UI 一路自己存着
 *   dateISO                    ← 生成分享卡的这一刻
 *
 * 这一步在接口文档 V0.1 里漏写了，已在第 3 节 M9 处补回。
 */
export function buildShareCardData(
  report: ReportData,
  pressure: PressureLevel,
  now: Date = new Date(),
): ShareCardData {
  return {
    offerIndex: report.offerIndex,
    radar: report.radar,
    verdict: report.verdict,
    pressureLevel: pressure,
    dateISO: now.toISOString(),
  };
}

export type ShareCardRenderer = (data: ShareCardData) => Promise<Blob>;

let renderer: ShareCardRenderer | null = null;

/** feature/report 合入后，在应用入口把他们的实现挂上来，覆盖掉过渡版即可。 */
export function registerShareCardRenderer(fn: ShareCardRenderer): void {
  renderer = fn;
}

export function getShareCardRenderer(): ShareCardRenderer | null {
  return renderer;
}

const CARD_W = 1080;
const CARD_H = 1440;
const HULL = "#0a0e13";
const RULE = "#1f2c39";
const INK = "#e6edf3";
const DIM = "#9fb0c0";
const FAINT = "#5e7183";
const SIGNAL = "#f5a524";
const MONO = '"JetBrains Mono Variable", ui-monospace, monospace';
const SANS = '"Noto Sans SC", system-ui, sans-serif';

/** 顶点朝上的正五边形，与屏上的 SVG 雷达同一套角度。 */
function vertexAt(cx: number, cy: number, r: number, i: number): [number, number] {
  const a = (i * 72 - 90) * (Math.PI / 180);
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const ch of text) {
    if (ctx.measureText(line + ch).width > maxWidth && line) {
      out.push(line);
      line = ch;
    } else {
      line += ch;
    }
  }
  if (line) out.push(line);
  return out;
}

/**
 * 过渡实现：报告模块的 canvas 绘制还没合入，先用这一版把「晒一张」这条路打通。
 * 只画 ShareCardData 里的四个字段，不引任何外部图片——画布因此不会被污染，
 * toBlob 拿不到结果只可能是字体或上下文的问题，按 E_RENDER_FAIL 报。
 */
export async function drawShareCard(data: ShareCardData): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new ChamberError("E_RENDER_FAIL", "这台浏览器画不出分享卡", true);

  // 字体没就绪就落笔，导出图里会掉回系统字体，中文尤其明显
  await document.fonts.ready;

  const dims = Object.keys(data.radar) as Array<keyof typeof data.radar>;

  ctx.fillStyle = HULL;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  ctx.strokeStyle = "rgba(51,71,90,.22)";
  ctx.lineWidth = 1;
  for (let x = 60; x < CARD_W; x += 60) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, CARD_H);
    ctx.stroke();
  }
  for (let y = 60; y < CARD_H; y += 60) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(CARD_W, y + 0.5);
    ctx.stroke();
  }
  ctx.fillStyle = SIGNAL;
  ctx.fillRect(0, 0, CARD_W, 6);

  const pad = 88;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = FAINT;
  ctx.font = `500 30px ${SANS}`;
  ctx.fillText("面试压力测试舱 · 复盘读数", pad, 150);

  ctx.fillStyle = DIM;
  ctx.font = `500 26px ${MONO}`;
  ctx.fillText(`OFFER INDEX / 100`, pad, 214);

  ctx.fillStyle = INK;
  ctx.font = `700 220px ${MONO}`;
  ctx.fillText(String(data.offerIndex), pad - 10, 400);
  const numW = ctx.measureText(String(data.offerIndex)).width;
  ctx.fillStyle = SIGNAL;
  ctx.fillRect(pad - 4, 440, Math.max(120, numW), 4);

  // verdict 由 M7 生成，长度不归 UI 控制：先降字号适配，实在塞不下才截，截了就打点
  const maxW = CARD_W - pad * 2 - 10;
  let verdictSize = 40;
  ctx.font = `400 ${verdictSize}px ${SANS}`;
  let verdictLines = wrap(ctx, data.verdict, maxW);
  while (verdictLines.length > 3 && verdictSize > 32) {
    verdictSize -= 4;
    ctx.font = `400 ${verdictSize}px ${SANS}`;
    verdictLines = wrap(ctx, data.verdict, maxW);
  }
  if (verdictLines.length > 3) {
    const last = verdictLines[2];
    let trimmed = last;
    while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxW) {
      trimmed = trimmed.slice(0, -1);
    }
    verdictLines = [verdictLines[0], verdictLines[1], `${trimmed}…`];
  }
  ctx.fillStyle = DIM;
  verdictLines.forEach((line, i) => {
    ctx.fillText(line, pad, 520 + i * (verdictSize + 20));
  });

  const cx = CARD_W / 2;
  const cy = 940;
  const r = 250;
  ctx.strokeStyle = RULE;
  ctx.lineWidth = 1;
  for (const ring of [0.25, 0.5, 0.75, 1]) {
    ctx.beginPath();
    dims.forEach((_, i) => {
      const [x, y] = vertexAt(cx, cy, r * ring, i);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.stroke();
  }
  dims.forEach((_, i) => {
    const [x, y] = vertexAt(cx, cy, r, i);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(x, y);
    ctx.stroke();
  });

  ctx.beginPath();
  dims.forEach((key, i) => {
    const [x, y] = vertexAt(cx, cy, (r * Math.max(0, Math.min(5, data.radar[key]))) / 5, i);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.fillStyle = "rgba(245,165,36,.16)";
  ctx.fill();
  ctx.strokeStyle = SIGNAL;
  ctx.lineWidth = 3;
  ctx.stroke();

  dims.forEach((key, i) => {
    const [lx, ly] = vertexAt(cx, cy, r + 56, i);
    ctx.textAlign = lx < cx - 8 ? "right" : lx > cx + 8 ? "left" : "center";
    ctx.fillStyle = DIM;
    ctx.font = `500 30px ${SANS}`;
    ctx.fillText(DIMENSION_LABEL[key], lx, ly - 6);
    ctx.fillStyle = SIGNAL;
    ctx.font = `700 30px ${MONO}`;
    ctx.fillText(data.radar[key].toFixed(1), lx, ly + 30);
  });
  ctx.textAlign = "left";

  ctx.strokeStyle = RULE;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad, 1300.5);
  ctx.lineTo(CARD_W - pad, 1300.5);
  ctx.stroke();

  ctx.fillStyle = FAINT;
  ctx.font = `500 28px ${SANS}`;
  ctx.fillText(`压力等级 ${PRESSURE_LABEL[data.pressureLevel]}`, pad, 1360);
  const stamp = new Date(data.dateISO);
  const date = `${stamp.getFullYear()}-${String(stamp.getMonth() + 1).padStart(2, "0")}-${String(
    stamp.getDate(),
  ).padStart(2, "0")}`;
  ctx.textAlign = "right";
  ctx.font = `500 28px ${MONO}`;
  ctx.fillText(date, CARD_W - pad, 1360);
  ctx.textAlign = "left";

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new ChamberError("E_RENDER_FAIL", "分享卡导出失败了，再点一次试试", true));
    }, "image/png");
  });
}
