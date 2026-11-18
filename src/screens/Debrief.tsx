import type { Chamber } from "../useChamber";
import { ReportModule } from "../../Report独立模块789";
import { Button } from "../components/ui";

export function Debrief({ chamber }: { chamber: Chamber }) {
  const report = chamber.report;
  if (!report) return null;

  return (
    <div className="mx-auto max-w-[1220px] px-4 pb-10 sm:px-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-4">
        <Button variant="primary" onClick={chamber.restart}>
          再进一次舱
        </Button>
        <p className="chamber-label">
          复盘、备战手册与分享卡都由报告模块（feature/report）生成，UI 不再另画一份。
        </p>
      </div>
      <ReportModule report={report} pressure={chamber.pressure} />
    </div>
  );
}
