import { DEMO_SESSION } from "../src/api/demoSession";
import type { ReportData } from "../src/types";

export function getDemoReport(): ReportData {
  const report = structuredClone(DEMO_SESSION.report);
  const script = structuredClone(DEMO_SESSION.script);

  report.turns = script.map((entry) => ({
    id: entry.turnId,
    interviewerId: entry.interviewerId,
    question: entry.question,
    jdRef: entry.jdRef,
    resumeRef: entry.resumeRef,
    answer: entry.scriptedAnswer,
    evaluation: entry.evaluation,
  }));

  return report;
}
