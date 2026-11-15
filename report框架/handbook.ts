import type { ExportHandbook } from "./contracts";

export const DOCX_MIME_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export const exportHandbook: ExportHandbook = async (report) => {
  void report;
  throw new Error("M8 已固定 ReportData 输入和 Blob 输出，DOCX 导出实现待接入。");
};
