import type { ShareCardData } from "../../src/types";
import { encodeApng } from "./apng";
import {
  SHARE_CARD_DURATION_MS,
  SHARE_CARD_HEIGHT,
  SHARE_CARD_WIDTH,
  drawShareCard,
} from "./drawShareCard";

export interface AnimatedShareCardOptions {
  fps?: number;
  width?: number;
  height?: number;
  onProgress?: (done: number, total: number) => void;
}

export const SHARE_CARD_ANIMATED_WIDTH = 720;
export const SHARE_CARD_ANIMATED_HEIGHT = 960;

export async function renderShareCardAnimated(
  data: ShareCardData,
  options: AnimatedShareCardOptions = {},
): Promise<Blob> {
  await document.fonts.ready;

  const fps = Math.min(15, Math.max(6, Math.round(options.fps ?? 10)));
  const width = Math.max(
    320,
    Math.round(options.width ?? SHARE_CARD_ANIMATED_WIDTH),
  );
  const height = Math.max(
    320,
    Math.round(options.height ?? SHARE_CARD_ANIMATED_HEIGHT),
  );
  const frameCount = Math.max(2, Math.round((SHARE_CARD_DURATION_MS / 1000) * fps));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("E_RENDER_FAIL");

  const paint = (timeMs: number) => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.scale(width / SHARE_CARD_WIDTH, height / SHARE_CARD_HEIGHT);
    drawShareCard(ctx, data, timeMs);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  };

  paint(SHARE_CARD_DURATION_MS);
  const defaultFrame = ctx.getImageData(0, 0, width, height);
  const denominator = Math.max(1, frameCount - 1);

  return encodeApng({
    width,
    height,
    defaultFrame,
    frameCount,
    delayMs: SHARE_CARD_DURATION_MS / denominator,
    onProgress: options.onProgress,
    frameAt: async (index) => {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });
      paint((index / denominator) * SHARE_CARD_DURATION_MS);
      return ctx.getImageData(0, 0, width, height);
    },
  });
}