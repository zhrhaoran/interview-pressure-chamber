import type { PressureLevel, ReportData, ShareCardData } from "../types";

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

/** feature/report 合入后，在应用入口把 canvas 绘制实现挂上来，UI 侧不需要再改。 */
export function registerShareCardRenderer(fn: ShareCardRenderer): void {
  renderer = fn;
}

export function getShareCardRenderer(): ShareCardRenderer | null {
  return renderer;
}
