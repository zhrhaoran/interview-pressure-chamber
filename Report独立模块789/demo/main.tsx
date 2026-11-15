import { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { PRESSURE_LABEL, type PressureLevel } from "../../src/types";
import { buildShareCardData, ReportModule } from "../index";
import { ShareCardPreview } from "./ShareCardPreview";
import { DEMO_SCENARIOS, SCENARIO_LABEL, type DemoScenario } from "./demo-data";
import "./demo.css";

const scenarioParam = new URLSearchParams(window.location.search).get("scenario");
const scenario: DemoScenario =
  scenarioParam === "empty" || scenarioParam === "long" ? scenarioParam : "complete";

function DemoApp() {
  const [pressure, setPressure] = useState<PressureLevel>("standard");
  const report = DEMO_SCENARIOS[scenario];
  const shareCardData = useMemo(
    () => buildShareCardData(report, pressure, new Date()),
    [report, pressure],
  );

  return (
    <>
      <header className="demo-toolbar">
        <div className="demo-toolbar__intro">
          <h1>复盘报告、备战手册与分享卡</h1>
          <p>下面是一场示例面试的完整结果。</p>
        </div>
        <div className="demo-toolbar__controls">
          <label className="demo-pressure">
            压力等级
            <select value={pressure} onChange={(event) => setPressure(event.target.value as PressureLevel)}>
              {(Object.keys(PRESSURE_LABEL) as PressureLevel[]).map((key) => (
                <option value={key} key={key}>{PRESSURE_LABEL[key]}</option>
              ))}
            </select>
          </label>
        </div>
      </header>
      <ShareCardPreview data={shareCardData} scenarioLabel={SCENARIO_LABEL[scenario]} />
      <ReportModule report={report} pressure={pressure} />
    </>
  );
}

createRoot(document.getElementById("root")!).render(<DemoApp />);