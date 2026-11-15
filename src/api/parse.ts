import { ChamberError } from "./errors";

/** M1 · parseResumeFile —— UI 自己提供并消费的接口，全程不联网。 */

export interface ParsedDoc {
  text: string;
  pages: number;
}

const TEXT_EXT = /\.(txt|md|markdown|csv|json)$/i;
const MAX_BYTES = 12 * 1024 * 1024;

export const ACCEPTED_EXTENSIONS = ".pdf,.docx,.txt,.md,.markdown";

export async function parseResumeFile(file: File): Promise<ParsedDoc> {
  if (file.size > MAX_BYTES) {
    throw new ChamberError("E_PARSE_FAIL", "文件超过 12MB，先精简一版再传", false);
  }
  const name = file.name.toLowerCase();
  try {
    if (TEXT_EXT.test(name)) return { text: await file.text(), pages: 1 };
    if (name.endsWith(".pdf")) return await parsePdf(file);
    if (name.endsWith(".docx")) return await parseDocx(file);
  } catch (err) {
    if (err instanceof ChamberError) throw err;
    throw new ChamberError(
      "E_PARSE_FAIL",
      `${file.name} 解析失败，改用直接粘贴文本`,
      false,
    );
  }
  throw new ChamberError("E_PARSE_FAIL", "只支持 pdf / docx / txt / md", false);
}

async function parsePdf(file: File): Promise<ParsedDoc> {
  const [{ getDocument, GlobalWorkerOptions }, workerMod] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?worker"),
  ]);
  if (!GlobalWorkerOptions.workerPort) {
    GlobalWorkerOptions.workerPort = new workerMod.default();
  }

  const loadingTask = getDocument({ data: await file.arrayBuffer() });
  const doc = await loadingTask.promise;
  const chunks: string[] = [];
  try {
    for (let i = 1; i <= doc.numPages; i += 1) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      chunks.push(
        content.items
          .map((item) => ("str" in item ? item.str : ""))
          .join(" ")
          .replace(/\s{2,}/g, " "),
      );
    }
  } finally {
    await loadingTask.destroy();
  }
  return { text: chunks.join("\n").trim(), pages: doc.numPages };
}

async function parseDocx(file: File): Promise<ParsedDoc> {
  const mammoth = (await import("mammoth")).default;
  const { value } = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  return { text: value.replace(/[ \t]{2,}/g, " ").trim(), pages: 1 };
}

/** 把粘贴进来的多行文本按项目符号切成条目，供简历预览使用。 */
export function toLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^[\s\-•·*]+/, "").trim())
    .filter(Boolean);
}
