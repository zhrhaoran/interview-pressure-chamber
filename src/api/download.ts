/** 浏览器端触发下载的两个小工具，M8 / M9 的落盘动作都走这里。 */

export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function download(filename: string, content: string, type = "text/markdown"): void {
  downloadBlob(filename, new Blob([content], { type: `${type};charset=utf-8` }));
}
