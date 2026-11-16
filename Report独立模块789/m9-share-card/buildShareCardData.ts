import type { PressureLevel, ReportData, ShareCardData } from "../../src/types";

export function buildShareCardData(
  report: ReportData,
  pressure: PressureLevel,
  now: Date = new Date(),
): ShareCardData {
  return {
    offerIndex: report.offerIndex,
    radar: { ...report.radar },
    verdict: report.verdict,
    pressureLevel: pressure,
    dateISO: now.toISOString(),
  };
}