import { useEffect, useRef, useState } from "react";
import type { ShareCardData } from "../../src/types";
import { renderShareCard } from "../m9-share-card";
import { playShareCardPreview } from "../m9-share-card/preview";

interface ShareCardPreviewProps {
  data: ShareCardData;
  scenarioLabel: string;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function ShareCardPreview({ data, scenarioLabel }: ShareCardPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stopAnimationRef = useRef<() => void>(() => undefined);
  const [exporting, setExporting] = useState(false);
  const [status, setStatus] = useState("");

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let cancelled = false;
    stopAnimationRef.current();
    setStatus("");

    void document.fonts.ready.then(() => {
      if (cancelled || !canvasRef.current) return;
      stopAnimationRef.current = playShareCardPreview(canvas, data);
    });

    return () => {
      cancelled = true;
      stopAnimationRef.current();
    };
  }, [data]);

  const replay = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    stopAnimationRef.current();
    stopAnimationRef.current = playShareCardPreview(canvas, data);
    setStatus("");
  };

  const saveStatic = async () => {
    if (exporting) return;
    setExporting(true);
    setStatus("");
    try {
      const blob = await renderShareCard(data);
      downloadBlob(blob, `面试分享卡-${scenarioLabel}.png`);
      setStatus("静图已生成，浏览器开始下载");
    } catch (error) {
      console.error(error);
      setStatus("生成失败，请重试");
    } finally {
      setExporting(false);
    }
  };

  return (
    <section className="demo-share" aria-labelledby="share-card-title">
      <div className="demo-share__stage">
        <canvas
          ref={canvasRef}
          className="demo-share__canvas"
          width={1080}
          height={1440}
          role="img"
          aria-label="M9 分享卡预览"
        />
      </div>
      <div className="demo-share__copy">
        <h2 id="share-card-title">分享卡</h2>
        <div className="demo-share__actions">
          <button
            type="button"
            className="demo-share__primary"
            onClick={saveStatic}
            disabled={exporting}
          >
            {exporting ? "正在生成..." : "保存静图 PNG"}
          </button>
          <button type="button" onClick={replay} disabled={exporting}>
            重播动画
          </button>
        </div>
        {status ? <p className="demo-share__status" role="status">{status}</p> : null}
        <p className="demo-share__note">
          卡片会自动播放一遍，想再看点「重播动画」；保存下来的是最终静图，尺寸 1080×1440。
        </p>
      </div>
    </section>
  );
}