import type { ShareCardData } from "../../src/types";
import {
  SHARE_CARD_DURATION_MS,
  SHARE_CARD_HEIGHT,
  SHARE_CARD_WIDTH,
  drawShareCard,
} from "./drawShareCard";

function prepareCanvas(canvas: HTMLCanvasElement) {
  if (canvas.width !== SHARE_CARD_WIDTH) canvas.width = SHARE_CARD_WIDTH;
  if (canvas.height !== SHARE_CARD_HEIGHT) canvas.height = SHARE_CARD_HEIGHT;
  return canvas.getContext("2d");
}

export function drawShareCardPreview(
  canvas: HTMLCanvasElement,
  data: ShareCardData,
  timeMs: number = SHARE_CARD_DURATION_MS,
) {
  const ctx = prepareCanvas(canvas);
  if (!ctx) return;
  drawShareCard(ctx, data, timeMs);
}

export function playShareCardPreview(
  canvas: HTMLCanvasElement,
  data: ShareCardData,
  onDone?: () => void,
) {
  const ctx = prepareCanvas(canvas);
  if (!ctx) return () => undefined;

  let frame = 0;
  let startedAt = 0;
  let cancelled = false;
  let finished = false;

  const finish = () => {
    if (cancelled || finished) return;
    finished = true;
    drawShareCard(ctx, data, SHARE_CARD_DURATION_MS);
    onDone?.();
  };

  const tick = (now: number) => {
    if (cancelled) return;
    if (startedAt === 0) startedAt = now;
    const elapsed = now - startedAt;
    if (elapsed >= SHARE_CARD_DURATION_MS) {
      finish();
      return;
    }
    drawShareCard(ctx, data, elapsed);
    frame = requestAnimationFrame(tick);
  };

  frame = requestAnimationFrame(tick);
  const fallback = window.setTimeout(finish, SHARE_CARD_DURATION_MS + 120);

  return () => {
    cancelled = true;
    cancelAnimationFrame(frame);
    window.clearTimeout(fallback);
  };
}