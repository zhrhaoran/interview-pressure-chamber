import type { PressureLevel, ReportData, ShareCardData } from "../src/types";

export type {
  Dimension,
  JDRequirement,
  PressureLevel,
  QuestionTurn,
  ReportData,
  RiskyClaim,
  ShareCardData,
} from "../src/types";

export interface FinishSessionInput {
  sessionId: string;
  apiKey: string;
}

export type FinishSession = (input: FinishSessionInput) => Promise<ReportData>;

export type ExportHandbook = (report: ReportData) => Promise<Blob>;

export type RenderShareCard = (data: ShareCardData) => Promise<Blob>;

export interface ReportScreenProps {
  report: ReportData;
  pressure: PressureLevel;
}
