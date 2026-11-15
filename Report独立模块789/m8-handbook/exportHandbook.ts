import type { ReportData } from "../../src/types";
import { buildDocumentXml } from "./document";
import {
  APP_XML,
  CONTENT_TYPES,
  CORE_XML,
  DOCUMENT_RELS,
  ROOT_RELS,
  STYLES_XML,
} from "./package-parts";
import { createZipBlob, type ZipEntry } from "./zip";

const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export async function exportHandbook(report: ReportData): Promise<Blob> {
  const encoder = new TextEncoder();
  const entries: ZipEntry[] = [
    { name: "[Content_Types].xml", data: encoder.encode(CONTENT_TYPES) },
    { name: "_rels/.rels", data: encoder.encode(ROOT_RELS) },
    { name: "docProps/core.xml", data: encoder.encode(CORE_XML) },
    { name: "docProps/app.xml", data: encoder.encode(APP_XML) },
    { name: "word/document.xml", data: encoder.encode(buildDocumentXml(report)) },
    { name: "word/styles.xml", data: encoder.encode(STYLES_XML) },
    { name: "word/_rels/document.xml.rels", data: encoder.encode(DOCUMENT_RELS) },
  ];
  return createZipBlob(entries, DOCX_MIME);
}