import { useEffect, useState } from "react";
import { PRESSURE_LABEL, type PressureLevel, type ReportData } from "../../src/types";
import { ReportView } from "../m7-report";
import { exportHandbook } from "../m8-handbook";
import { buildShareCardData, renderShareCard } from "../m9-share-card";
import "./reportModule.css";

export interface ReportModuleProps {
  report: ReportData;
  pressure: PressureLevel;
}

type ExportKind = "handbook" | "card";

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function ReportModule({ report, pressure }: ReportModuleProps) {
  const [busy, setBusy] = useState<ExportKind | null>(null);
  const [status, setStatus] = useState("");

  useEffect(() => setStatus(""), [report, pressure]);

  const run = async (kind: ExportKind) => {
    if (busy) return;
    setBusy(kind);
    setStatus(kind === "handbook" ? "正在生成 Word 手册..." : "正在生成分享卡...");
    try {
      if (kind === "handbook") {
        download(await exportHandbook(report), "面试备战手册.docx");
        setStatus("备战手册已生成");
      } else {
        const data = buildShareCardData(report, pressure, new Date());
        download(await renderShareCard(data), "面试分享卡-1080x1440.png");
        setStatus("分享卡已生成：1080×1440 PNG");
      }
    } catch (error) {
      console.error(error);
      setStatus("生成失败，请重试");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="report-module" data-pressure={pressure}>
      <ReportView report={report} pressure={pressure} />
      <div className="report-kit">
        <div className="report-kit__intro">
          <span>把这份结果带走</span>
          <p>
            复盘报告、备战手册和分享卡都来自这一场的结果
            <small>当前压力：{PRESSURE_LABEL[pressure]}</small>
          </p>
        </div>
        <div className="report-kit__actions">
          <button type="button" onClick={() => run("handbook")} disabled={busy !== null}>
            {busy === "handbook" ? "正在生成..." : "下载备战手册 DOCX"}
          </button>
          <button type="button" onClick={() => run("card")} disabled={busy !== null}>
            {busy === "card" ? "正在生成..." : "保存分享卡 PNG"}
          </button>
        </div>
        <p className="report-kit__status" role="status">
          {status}
        </p>
      </div>
    </div>
  );
}