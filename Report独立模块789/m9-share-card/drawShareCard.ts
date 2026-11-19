import {
  DIMENSION_LABEL,
  DIMENSIONS,
  PRESSURE_HINT,
  PRESSURE_LABEL,
  type Dimension,
  type PressureLevel,
  type ShareCardData,
} from "../../src/types";

export const SHARE_CARD_WIDTH = 1080;
export const SHARE_CARD_HEIGHT = 1440;
export const SHARE_CARD_DURATION_MS = 3000;

const FONT_SANS = '"Noto Sans SC", "Microsoft YaHei", "PingFang SC", sans-serif';
const FONT_MONO = '"JetBrains Mono", "Cascadia Mono", Consolas, monospace';
const NO_LINE_START = new Set([
  "，", "。", "；", "：", "、", "！", "？", "）", "》", "」", "』", "】", "”", "’", "…",
  ",", ".", ";", ":", "!", "?", ")", "]", "}",
]);

interface Accent {
  primary: string;
  secondary: string;
  rgb: string;
}

const ACCENTS: Record<PressureLevel, Accent> = {
  intern: { primary: "#5eead4", secondary: "#38bdf8", rgb: "94,234,212" },
  standard: { primary: "#ff9d5c", secondary: "#fbbf24", rgb: "255,157,92" },
  hell: { primary: "#ff5c7a", secondary: "#f97316", rgb: "255,92,122" },
};

interface Spark {
  x: number;
  y: number;
  radius: number;
  phase: number;
}

const SPARKS: Spark[] = Array.from({ length: 26 }, (_, index) => {
  let seed = (index + 1) * 2654435761;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  return {
    x: 70 + random() * 940,
    y: 80 + random() * 1280,
    radius: 0.9 + random() * 1.6,
    phase: random() * Math.PI * 2,
  };
});

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function easeOutCubic(value: number) {
  const t = clamp(value, 0, 1);
  return 1 - Math.pow(1 - t, 3);
}

function easeInOut(value: number) {
  const t = clamp(value, 0, 1);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function stage(time: number, start: number, end: number) {
  return easeOutCubic((time - start) / (end - start));
}

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function formatDate(dateISO: string) {
  const date = new Date(dateISO);
  if (Number.isNaN(date.getTime())) return "----.--.--";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}.${month}.${day}`;
}

function accentPoint(dimension: Dimension, value: number, centerX: number, centerY: number, radius: number) {
  const index = DIMENSIONS.indexOf(dimension);
  const angle = (Math.PI * 2 * index) / DIMENSIONS.length - Math.PI / 2;
  const distance = (clamp(value, 0, 5) / 5) * radius;
  return {
    x: centerX + Math.cos(angle) * distance,
    y: centerY + Math.sin(angle) * distance,
  };
}

function labelPoint(index: number, centerX: number, centerY: number, radius: number) {
  const angle = (Math.PI * 2 * index) / DIMENSIONS.length - Math.PI / 2;
  return {
    x: centerX + Math.cos(angle) * radius,
    y: centerY + Math.sin(angle) * radius,
  };
}

interface Fingerprint {
  strongest?: { dimension: Dimension; value: number };
  weakest?: { dimension: Dimension; value: number };
  zero: Dimension[];
  balanced: boolean;
}

function readFingerprint(data: ShareCardData): Fingerprint {
  const entries = DIMENSIONS.map((dimension) => {
    const raw = data.radar[dimension];
    return { dimension, value: clamp(Number.isFinite(raw) ? raw : 0, 0, 5) };
  });
  const covered = entries.filter((entry) => entry.value > 0.05);
  const zero = entries
    .filter((entry) => entry.value <= 0.05)
    .map((entry) => entry.dimension);

  if (covered.length === 0) return { zero, balanced: true };

  let strongest = covered[0];
  let weakest = covered[0];
  for (const entry of covered) {
    if (entry.value > strongest.value) strongest = entry;
    if (entry.value < weakest.value) weakest = entry;
  }

  return {
    strongest,
    weakest,
    zero,
    balanced: strongest.value - weakest.value < 0.05,
  };
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  accent: Accent,
  timeRatio: number,
) {
  const base = ctx.createLinearGradient(0, 0, 0, SHARE_CARD_HEIGHT);
  base.addColorStop(0, "#07130f");
  base.addColorStop(0.48, "#091b17");
  base.addColorStop(1, "#040b09");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT);

  const glowX = 820 + Math.sin(timeRatio * Math.PI * 2) * 46;
  const glowY = 300 + Math.cos(timeRatio * Math.PI * 2) * 34;
  const glow = ctx.createRadialGradient(glowX, glowY, 20, glowX, glowY, 720);
  glow.addColorStop(0, `rgba(${accent.rgb},0.22)`);
  glow.addColorStop(0.42, `rgba(${accent.rgb},0.07)`);
  glow.addColorStop(1, `rgba(${accent.rgb},0)`);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT);

  const lowerGlow = ctx.createRadialGradient(180, 1240, 10, 180, 1240, 560);
  lowerGlow.addColorStop(0, "rgba(56,189,248,0.08)");
  lowerGlow.addColorStop(1, "rgba(56,189,248,0)");
  ctx.fillStyle = lowerGlow;
  ctx.fillRect(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT);

  const gridSize = 90;
  const offset = (timeRatio * 24) % gridSize;
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.042)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = -gridSize + offset; x <= SHARE_CARD_WIDTH + gridSize; x += gridSize) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, SHARE_CARD_HEIGHT);
  }
  for (let y = -gridSize + offset * 0.42; y <= SHARE_CARD_HEIGHT + gridSize; y += gridSize) {
    ctx.moveTo(0, y);
    ctx.lineTo(SHARE_CARD_WIDTH, y);
  }
  ctx.stroke();

  ctx.strokeStyle = "rgba(255,255,255,0.022)";
  ctx.beginPath();
  for (let x = -SHARE_CARD_HEIGHT; x <= SHARE_CARD_WIDTH; x += 220) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x + SHARE_CARD_HEIGHT, SHARE_CARD_HEIGHT);
  }
  ctx.stroke();
  ctx.restore();

  for (const spark of SPARKS) {
    const twinkle = 0.13 + Math.sin(timeRatio * Math.PI * 4 + spark.phase) * 0.08;
    ctx.beginPath();
    ctx.fillStyle = `rgba(${accent.rgb},${Math.max(0.04, twinkle)})`;
    ctx.arc(spark.x, spark.y, spark.radius, 0, Math.PI * 2);
    ctx.fill();
  }

  const sweep = clamp(timeRatio / 0.82, 0, 1);
  if (sweep < 1) {
    const y = 70 + sweep * 1290;
    const scan = ctx.createLinearGradient(0, y, SHARE_CARD_WIDTH, y);
    scan.addColorStop(0, `rgba(${accent.rgb},0)`);
    scan.addColorStop(0.18, `rgba(${accent.rgb},0.16)`);
    scan.addColorStop(0.5, "rgba(255,255,255,0.11)");
    scan.addColorStop(0.82, `rgba(${accent.rgb},0.16)`);
    scan.addColorStop(1, `rgba(${accent.rgb},0)`);
    ctx.save();
    ctx.globalAlpha = 1 - sweep;
    ctx.fillStyle = scan;
    ctx.fillRect(0, y, SHARE_CARD_WIDTH, 2);
    ctx.shadowColor = accent.primary;
    ctx.shadowBlur = 18;
    ctx.fillRect(0, y - 1, SHARE_CARD_WIDTH, 4);
    ctx.restore();
  }

  const vignette = ctx.createRadialGradient(
    SHARE_CARD_WIDTH / 2,
    SHARE_CARD_HEIGHT / 2,
    260,
    SHARE_CARD_WIDTH / 2,
    SHARE_CARD_HEIGHT / 2,
    920,
  );
  vignette.addColorStop(0, "rgba(0,0,0,0)");
  vignette.addColorStop(1, "rgba(0,0,0,0.46)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT);
}

function drawFrame(
  ctx: CanvasRenderingContext2D,
  accent: Accent,
  timeRatio: number,
) {
  const inset = 30;
  roundedRect(
    ctx,
    inset,
    inset,
    SHARE_CARD_WIDTH - inset * 2,
    SHARE_CARD_HEIGHT - inset * 2,
    38,
  );
  ctx.strokeStyle = "rgba(255,255,255,0.11)";
  ctx.lineWidth = 1.6;
  ctx.stroke();

  roundedRect(ctx, 44, 44, SHARE_CARD_WIDTH - 88, SHARE_CARD_HEIGHT - 88, 30);
  ctx.strokeStyle = "rgba(255,255,255,0.035)";
  ctx.lineWidth = 1;
  ctx.stroke();

  const travel = clamp(timeRatio / 0.88, 0, 1);
  if (travel < 1) {
    ctx.save();
    roundedRect(
      ctx,
      inset,
      inset,
      SHARE_CARD_WIDTH - inset * 2,
      SHARE_CARD_HEIGHT - inset * 2,
      38,
    );
    ctx.setLineDash([120, 4140]);
    ctx.lineDashOffset = -travel * 3960;
    ctx.strokeStyle = accent.primary;
    ctx.lineWidth = 3;
    ctx.globalAlpha = 1 - travel * 0.72;
    ctx.shadowColor = accent.primary;
    ctx.shadowBlur = 22;
    ctx.stroke();
    ctx.restore();
  }

  const cornerAlpha = 0.22 + 0.45 * stage(timeRatio, 0.04, 0.22);
  ctx.save();
  ctx.strokeStyle = `rgba(${accent.rgb},${cornerAlpha})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(76, 112);
  ctx.lineTo(76, 76);
  ctx.lineTo(112, 76);
  ctx.moveTo(SHARE_CARD_WIDTH - 112, 76);
  ctx.lineTo(SHARE_CARD_WIDTH - 76, 76);
  ctx.lineTo(SHARE_CARD_WIDTH - 76, 112);
  ctx.moveTo(76, SHARE_CARD_HEIGHT - 112);
  ctx.lineTo(76, SHARE_CARD_HEIGHT - 76);
  ctx.lineTo(112, SHARE_CARD_HEIGHT - 76);
  ctx.moveTo(SHARE_CARD_WIDTH - 112, SHARE_CARD_HEIGHT - 76);
  ctx.lineTo(SHARE_CARD_WIDTH - 76, SHARE_CARD_HEIGHT - 76);
  ctx.lineTo(SHARE_CARD_WIDTH - 76, SHARE_CARD_HEIGHT - 112);
  ctx.stroke();
  ctx.restore();
}

function drawHeader(
  ctx: CanvasRenderingContext2D,
  data: ShareCardData,
  accent: Accent,
  timeRatio: number,
) {
  const progress = stage(timeRatio, 0.04, 0.24);
  const offsetY = (1 - progress) * 20;

  ctx.save();
  ctx.globalAlpha = progress;
  ctx.translate(0, offsetY);

  ctx.beginPath();
  ctx.fillStyle = accent.primary;
  ctx.arc(95, 102, 4.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = `600 19px ${FONT_MONO}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(232,243,238,0.58)";
  ctx.fillText("INTERVIEW PRESSURE CHAMBER", 112, 103);

  const titleGradient = ctx.createLinearGradient(90, 136, 650, 184);
  titleGradient.addColorStop(0, "#f2fbf6");
  titleGradient.addColorStop(1, accent.primary);
  ctx.font = `700 47px ${FONT_SANS}`;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = titleGradient;
  ctx.fillText("分享卡", 90, 171);

  ctx.font = `400 21px ${FONT_SANS}`;
  ctx.fillStyle = "rgba(226,241,234,0.45)";
  ctx.fillText("INTERVIEW SHARECARD · 本场模拟结果", 90, 207);

  ctx.font = `500 22px ${FONT_MONO}`;
  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(226,241,234,0.58)";
  ctx.fillText(formatDate(data.dateISO), 990, 105);

  const badgeText = PRESSURE_LABEL[data.pressureLevel];
  ctx.font = `600 20px ${FONT_SANS}`;
  const badgeWidth = ctx.measureText(badgeText).width + 68;
  const badgeHeight = 42;
  const badgeX = 990 - badgeWidth;
  const badgeY = 128;

  roundedRect(ctx, badgeX, badgeY, badgeWidth, badgeHeight, 21);
  ctx.fillStyle = `rgba(${accent.rgb},0.12)`;
  ctx.fill();
  ctx.strokeStyle = `rgba(${accent.rgb},0.4)`;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.beginPath();
  ctx.fillStyle = accent.primary;
  ctx.arc(badgeX + 23, badgeY + badgeHeight / 2, 4.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#e9f5ef";
  ctx.fillText(badgeText, badgeX + 39, badgeY + badgeHeight / 2 + 1);

  ctx.restore();
}

function drawOffer(
  ctx: CanvasRenderingContext2D,
  data: ShareCardData,
  accent: Accent,
  timeRatio: number,
) {
  const progress = stage(timeRatio, 0.1, 0.44);
  const score = clamp(Number.isFinite(data.offerIndex) ? data.offerIndex : 0, 0, 100);
  const centerX = 280;
  const centerY = 922;
  const radius = 118;

  ctx.save();
  ctx.globalAlpha = progress;
  ctx.translate(0, (1 - progress) * 18);

  ctx.fillStyle = accent.primary;
  ctx.fillRect(90, 792, 22, 2);
  ctx.font = `600 19px ${FONT_MONO}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = accent.primary;
  ctx.fillText("OFFER INDEX", 122, 794);

  const ringGlow = ctx.createRadialGradient(centerX, centerY, 24, centerX, centerY, 118);
  ringGlow.addColorStop(0, `rgba(${accent.rgb},0.16)`);
  ringGlow.addColorStop(1, `rgba(${accent.rgb},0)`);
  ctx.fillStyle = ringGlow;
  ctx.beginPath();
  ctx.arc(centerX, centerY, 118, 0, Math.PI * 2);
  ctx.fill();

  const tickCount = 56;
  const activeTicks = tickCount * (score / 100) * progress;
  for (let index = 0; index < tickCount; index += 1) {
    const angle = -Math.PI / 2 + (index / tickCount) * Math.PI * 2;
    const inner = radius + 12;
    const outer = radius + 19;
    ctx.beginPath();
    ctx.strokeStyle = index < activeTicks
      ? `rgba(${accent.rgb},0.78)`
      : "rgba(255,255,255,0.09)";
    ctx.lineWidth = index < activeTicks ? 2.6 : 2;
    ctx.moveTo(centerX + Math.cos(angle) * inner, centerY + Math.sin(angle) * inner);
    ctx.lineTo(centerX + Math.cos(angle) * outer, centerY + Math.sin(angle) * outer);
    ctx.stroke();
  }

  const startAngle = Math.PI * 0.75;
  const sweep = Math.PI * 1.5;
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius, startAngle, startAngle + sweep);
  ctx.strokeStyle = "rgba(255,255,255,0.075)";
  ctx.lineWidth = 10;
  ctx.lineCap = "round";
  ctx.stroke();

  if (score > 0 && progress > 0) {
    const valueEnd = startAngle + sweep * (score / 100) * progress;
    const valueGradient = ctx.createLinearGradient(
      centerX - radius,
      centerY + radius,
      centerX + radius,
      centerY - radius,
    );
    valueGradient.addColorStop(0, accent.primary);
    valueGradient.addColorStop(1, accent.secondary);
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius, startAngle, valueEnd);
    ctx.strokeStyle = valueGradient;
    ctx.lineWidth = 10;
    ctx.lineCap = "round";
    ctx.shadowColor = accent.primary;
    ctx.shadowBlur = 22;
    ctx.stroke();
    ctx.shadowBlur = 0;

    ctx.beginPath();
    ctx.fillStyle = accent.primary;
    ctx.arc(
      centerX + Math.cos(valueEnd) * radius,
      centerY + Math.sin(valueEnd) * radius,
      5.5,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  const displayScore = Math.round(score * easeOutCubic(progress));
  const scoreText = String(displayScore);
  const numberSize = scoreText.length >= 3 ? 112 : 150;
  const numberGradient = ctx.createLinearGradient(
    centerX - 90,
    centerY - 100,
    centerX + 90,
    centerY + 90,
  );
  numberGradient.addColorStop(0, "#ffffff");
  numberGradient.addColorStop(0.62, "#eefcf5");
  numberGradient.addColorStop(1, accent.primary);
  ctx.font = `800 ${numberSize}px ${FONT_SANS}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = numberGradient;
  ctx.shadowColor = `rgba(${accent.rgb},0.38)`;
  ctx.shadowBlur = 26;
  ctx.fillText(scoreText, centerX, centerY - 6);
  ctx.shadowBlur = 0;

  ctx.font = `500 19px ${FONT_MONO}`;
  ctx.fillStyle = "rgba(226,241,234,0.42)";
  ctx.fillText("/ 100", centerX, centerY + 92);

  ctx.font = `400 21px ${FONT_SANS}`;
  ctx.fillStyle = "rgba(226,241,234,0.56)";
  ctx.fillText("本场综合指数", centerX, 1072);

  ctx.restore();
}

function drawRadar(
  ctx: CanvasRenderingContext2D,
  data: ShareCardData,
  accent: Accent,
  timeRatio: number,
) {
  const progress = stage(timeRatio, 0.22, 0.56);
  const centerX = 775;
  const centerY = 928;
  const radius = 116;
  const values = DIMENSIONS.map((dimension) => {
    const value = data.radar[dimension];
    return clamp(Number.isFinite(value) ? value : 0, 0, 5);
  });

  ctx.save();
  ctx.globalAlpha = progress;
  ctx.translate(0, (1 - progress) * 16);

  ctx.fillStyle = accent.primary;
  ctx.fillRect(520, 792, 22, 2);
  ctx.font = `600 22px ${FONT_SANS}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(232,243,238,0.82)";
  ctx.fillText("本场五维", 554, 794);

  for (let ring = 1; ring <= 5; ring += 1) {
    ctx.beginPath();
    DIMENSIONS.forEach((dimension, index) => {
      const point = accentPoint(dimension, ring, centerX, centerY, radius);
      if (index === 0) ctx.moveTo(point.x, point.y);
      else ctx.lineTo(point.x, point.y);
    });
    ctx.closePath();
    ctx.strokeStyle = ring === 5 ? `rgba(${accent.rgb},0.23)` : "rgba(255,255,255,0.09)";
    ctx.lineWidth = ring === 5 ? 1.4 : 1;
    ctx.stroke();
  }

  DIMENSIONS.forEach((dimension) => {
    const point = accentPoint(dimension, 5, centerX, centerY, radius);
    ctx.beginPath();
    ctx.strokeStyle = "rgba(255,255,255,0.08)";
    ctx.lineWidth = 1;
    ctx.moveTo(centerX, centerY);
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
  });

  const polygon = DIMENSIONS.map((dimension, index) => {
    const value = values[index] * progress;
    return accentPoint(dimension, value, centerX, centerY, radius);
  });
  ctx.beginPath();
  polygon.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  });
  ctx.closePath();
  ctx.fillStyle = `rgba(${accent.rgb},0.16)`;
  ctx.fill();
  ctx.strokeStyle = accent.primary;
  ctx.lineWidth = 2.2;
  ctx.shadowColor = `rgba(${accent.rgb},0.55)`;
  ctx.shadowBlur = 14;
  ctx.stroke();
  ctx.shadowBlur = 0;

  DIMENSIONS.forEach((_, index) => {
    const point = polygon[index];
    const dotProgress = clamp((progress - index * 0.08) / 0.48, 0, 1);
    if (dotProgress <= 0) return;
    ctx.beginPath();
    ctx.fillStyle = accent.primary;
    ctx.arc(point.x, point.y, 4.3 * dotProgress, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.arc(point.x, point.y, 1.7 * dotProgress, 0, Math.PI * 2);
    ctx.fill();
  });

  DIMENSIONS.forEach((dimension, index) => {
    const anchor = labelPoint(index, centerX, centerY, 146);
    const textAlign = Math.abs(anchor.x - centerX) < 8
      ? "center"
      : anchor.x > centerX
        ? "left"
        : "right";
    ctx.textAlign = textAlign;
    ctx.textBaseline = "middle";
    ctx.font = `500 25px ${FONT_SANS}`;
    ctx.fillStyle = "rgba(232,243,238,0.78)";
    ctx.fillText(DIMENSION_LABEL[dimension], anchor.x, anchor.y - 9);
    ctx.font = `500 21px ${FONT_MONO}`;
    ctx.fillStyle = accent.primary;
    ctx.fillText(values[index].toFixed(1), anchor.x, anchor.y + 14);
  });

  ctx.restore();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  font: string,
) {
  ctx.font = font;
  const paragraphs = text.replace(/\r/g, "").split("\n");
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    const tokens = paragraph.match(/[A-Za-z0-9_./%+\-:]+|\s+|./gu) ?? [];
    let line = "";

    const pushLine = () => {
      const trimmed = line.trimEnd();
      if (trimmed.length > 0) lines.push(trimmed);
      line = "";
    };

    for (const token of tokens) {
      if (token.trim().length === 0) {
        if (line.length > 0) line += " ";
        continue;
      }
      if (ctx.measureText(line + token).width <= maxWidth) {
        line += token;
        continue;
      }
      if (line.length > 0 && NO_LINE_START.has(token)) {
        line += token;
        pushLine();
        continue;
      }
      if (line.length > 0) pushLine();
      if (ctx.measureText(token).width <= maxWidth) {
        line = token;
        continue;
      }
      for (const char of token) {
        if (line.length > 0 && ctx.measureText(line + char).width > maxWidth) pushLine();
        line += char;
      }
    }
    pushLine();
  }

  return lines.length > 0 ? lines : [""];
}

function truncateLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let result = text;
  while (result.length > 1) {
    result = result.slice(0, -1);
    const candidate = `${result}…`;
    if (ctx.measureText(candidate).width <= maxWidth) return candidate;
  }
  return "…";
}

function fitVerdict(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxHeight: number,
) {
  const sizes = [40, 36, 32, 29, 26];
  for (const size of sizes) {
    const font = `500 ${size}px ${FONT_SANS}`;
    const lineHeight = size * 1.42;
    const lines = wrapText(ctx, text, maxWidth, font);
    if (lines.length * lineHeight <= maxHeight) {
      return { fontSize: size, lineHeight, lines };
    }
  }

  const fontSize = 26;
  const font = `500 ${fontSize}px ${FONT_SANS}`;
  const lineHeight = fontSize * 1.42;
  const maxLines = Math.max(1, Math.floor(maxHeight / lineHeight));
  const allLines = wrapText(ctx, text, maxWidth, font);
  const lines = allLines.slice(0, maxLines);
  if (allLines.length > maxLines && lines.length > 0) {
    lines[lines.length - 1] = truncateLine(ctx, `${lines[lines.length - 1]}…`, maxWidth);
  }
  return { fontSize, lineHeight, lines };
}

function drawVerdict(
  ctx: CanvasRenderingContext2D,
  data: ShareCardData,
  accent: Accent,
  timeRatio: number,
) {
  const headingProgress = stage(timeRatio, 0.12, 0.28);
  const panelProgress = stage(timeRatio, 0.16, 0.34);
  const textProgress = stage(timeRatio, 0.2, 0.72);

  ctx.save();
  ctx.globalAlpha = headingProgress;
  ctx.fillStyle = accent.primary;
  ctx.fillRect(90, 266, 22, 2);
  ctx.font = `700 24px ${FONT_SANS}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#eaf5f0";
  ctx.fillText("本场结论", 122, 268);
  ctx.font = `500 17px ${FONT_MONO}`;
  ctx.fillStyle = `rgba(${accent.rgb},0.72)`;
  ctx.fillText("VERDICT", 240, 268);

  const rule = ctx.createLinearGradient(350, 0, 990, 0);
  rule.addColorStop(0, `rgba(${accent.rgb},0.24)`);
  rule.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = rule;
  ctx.fillRect(350, 266, 640, 1);
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = panelProgress;
  const panelX = 90;
  const panelY = 300;
  const panelWidth = 900;
  const panelHeight = 340;
  roundedRect(ctx, panelX, panelY, panelWidth, panelHeight, 28);
  const panelGradient = ctx.createLinearGradient(panelX, panelY, panelX + panelWidth, panelY + panelHeight);
  panelGradient.addColorStop(0, "rgba(255,255,255,0.045)");
  panelGradient.addColorStop(0.55, "rgba(255,255,255,0.024)");
  panelGradient.addColorStop(1, `rgba(${accent.rgb},0.035)`);
  ctx.fillStyle = panelGradient;
  ctx.fill();
  ctx.strokeStyle = `rgba(${accent.rgb},0.17)`;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  roundedRect(ctx, 104, 332, 4, 276, 2);
  const barGradient = ctx.createLinearGradient(0, 332, 0, 608);
  barGradient.addColorStop(0, accent.primary);
  barGradient.addColorStop(1, `rgba(${accent.rgb},0.15)`);
  ctx.fillStyle = barGradient;
  ctx.fill();

  ctx.font = `700 84px Georgia, "Times New Roman", serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = `rgba(${accent.rgb},0.13)`;
  ctx.fillText("“", 116, 316);
  ctx.restore();

  const verdict = data.verdict.trim() || "本场没有生成可展示的结论。";
  const fitted = fitVerdict(ctx, verdict, 805, 280);
  const blockHeight = fitted.lines.length * fitted.lineHeight;
  const blockTop = 338 + Math.max(0, (280 - blockHeight) / 2);
  const firstBaseline = blockTop + fitted.fontSize * 0.86;
  const totalChars = fitted.lines.reduce((sum, line) => sum + line.length, 0);
  const visibleChars = Math.floor(totalChars * easeInOut(textProgress));
  let lineStart = 0;
  let cursor: { x: number; y: number } | null = null;

  ctx.save();
  ctx.globalAlpha = panelProgress;
  ctx.font = `500 ${fitted.fontSize}px ${FONT_SANS}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#e9f5ef";

  for (let index = 0; index < fitted.lines.length; index += 1) {
    const line = fitted.lines[index];
    const visible = clamp(visibleChars - lineStart, 0, line.length);
    const baseline = firstBaseline + index * fitted.lineHeight;
    if (visible > 0) {
      const text = line.slice(0, visible);
      ctx.fillText(text, 142, baseline);
      if (textProgress < 0.999) {
        cursor = { x: 142 + ctx.measureText(text).width + 4, y: baseline };
      }
    }
    lineStart += line.length;
  }

  if (cursor && textProgress > 0) {
    ctx.fillStyle = accent.primary;
    ctx.globalAlpha = panelProgress * 0.82;
    ctx.fillRect(cursor.x, cursor.y - fitted.fontSize * 0.86, 2.5, fitted.fontSize * 0.94);
  }
  ctx.restore();
}

function drawFingerprint(
  ctx: CanvasRenderingContext2D,
  data: ShareCardData,
  accent: Accent,
  timeRatio: number,
) {
  const progress = stage(timeRatio, 0.36, 0.54);
  const fingerprint = readFingerprint(data);

  let topLabel = "最稳的一维";
  let topValue = "暂无数据";
  let lowLabel = "最该补的一维";
  let lowValue = "先完成几轮问答";
  if (fingerprint.strongest && fingerprint.weakest) {
    topLabel = fingerprint.balanced ? "最高的一维" : "最稳的一维";
    lowLabel = fingerprint.balanced ? "最低的一维" : "最该补的一维";
    topValue = `${DIMENSION_LABEL[fingerprint.strongest.dimension]} ${fingerprint.strongest.value.toFixed(1)}`;
    lowValue = `${DIMENSION_LABEL[fingerprint.weakest.dimension]} ${fingerprint.weakest.value.toFixed(1)}`;
  }

  let zeroValue = "五项都有分";
  if (fingerprint.zero.length > 0) {
    zeroValue = `有 ${fingerprint.zero.length} 项 0 分`;
  }

  ctx.save();
  ctx.globalAlpha = progress;
  ctx.translate(0, (1 - progress) * 14);

  roundedRect(ctx, 90, 662, 900, 84, 20);
  ctx.fillStyle = `rgba(${accent.rgb},0.045)`;
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.strokeStyle = "rgba(255,255,255,0.09)";
  ctx.beginPath();
  ctx.moveTo(392, 682);
  ctx.lineTo(392, 726);
  ctx.moveTo(694, 682);
  ctx.lineTo(694, 726);
  ctx.stroke();

  const cells = [
    { x: 128, label: topLabel, value: topValue, highlight: Boolean(fingerprint.strongest) },
    { x: 430, label: lowLabel, value: lowValue, highlight: Boolean(fingerprint.weakest) },
    { x: 732, label: "五项状态", value: zeroValue, highlight: fingerprint.zero.length > 0 },
  ];

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  for (const cell of cells) {
    ctx.font = `500 20px ${FONT_SANS}`;
    ctx.fillStyle = "rgba(226,241,234,0.42)";
    ctx.fillText(cell.label, cell.x, 690);
    ctx.font = `600 28px ${FONT_SANS}`;
    ctx.fillStyle = cell.highlight ? "#eefaf4" : "rgba(226,241,234,0.5)";
    ctx.fillText(cell.value, cell.x, 722);
  }

  ctx.restore();
}

function drawChallenge(
  ctx: CanvasRenderingContext2D,
  data: ShareCardData,
  accent: Accent,
  timeRatio: number,
) {
  const progress = stage(timeRatio, 0.62, 0.84);
  const pressureLabel = PRESSURE_LABEL[data.pressureLevel] ?? PRESSURE_LABEL.standard;
  const pressureHint = PRESSURE_HINT[data.pressureLevel] ?? PRESSURE_HINT.standard;

  ctx.save();
  ctx.globalAlpha = progress;
  ctx.translate(0, (1 - progress) * 18);

  roundedRect(ctx, 90, 1116, 900, 164, 28);
  const panelGradient = ctx.createLinearGradient(90, 1116, 990, 1280);
  panelGradient.addColorStop(0, `rgba(${accent.rgb},0.15)`);
  panelGradient.addColorStop(0.6, `rgba(${accent.rgb},0.06)`);
  panelGradient.addColorStop(1, "rgba(255,255,255,0.025)");
  ctx.fillStyle = panelGradient;
  ctx.fill();
  ctx.strokeStyle = `rgba(${accent.rgb},0.32)`;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  roundedRect(ctx, 104, 1148, 4, 100, 2);
  const barGradient = ctx.createLinearGradient(0, 1148, 0, 1248);
  barGradient.addColorStop(0, accent.primary);
  barGradient.addColorStop(1, `rgba(${accent.rgb},0.12)`);
  ctx.fillStyle = barGradient;
  ctx.fill();

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.font = `600 18px ${FONT_MONO}`;
  ctx.fillStyle = `rgba(${accent.rgb},0.88)`;
  ctx.fillText("CHALLENGE / 换你来答", 128, 1146);

  ctx.font = `700 38px ${FONT_SANS}`;
  ctx.fillStyle = "#effaf5";
  ctx.fillText("这套追问，换你来答能拿多少分？", 128, 1192);

  ctx.font = `400 22px ${FONT_SANS}`;
  ctx.fillStyle = "rgba(226,241,234,0.52)";
  ctx.fillText(`压力等级：${pressureLabel} · ${pressureHint}`, 128, 1239);

  ctx.beginPath();
  ctx.fillStyle = `rgba(${accent.rgb},0.12)`;
  ctx.arc(922, 1198, 40, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = `rgba(${accent.rgb},0.45)`;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.font = `600 34px ${FONT_MONO}`;
  ctx.textAlign = "center";
  ctx.fillStyle = accent.primary;
  ctx.fillText("→", 922, 1199);

  ctx.restore();
}

function drawFooter(
  ctx: CanvasRenderingContext2D,
  data: ShareCardData,
  accent: Accent,
  timeRatio: number,
) {
  const progress = stage(timeRatio, 0.66, 0.86);

  ctx.save();
  ctx.globalAlpha = progress;
  ctx.translate(0, (1 - progress) * 12);

  const rule = ctx.createLinearGradient(90, 0, 990, 0);
  rule.addColorStop(0, `rgba(${accent.rgb},0.28)`);
  rule.addColorStop(0.55, "rgba(255,255,255,0.08)");
  rule.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = rule;
  ctx.fillRect(90, 1300, 900, 1);

  ctx.font = `400 21px ${FONT_SANS}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(226,241,234,0.55)";
  ctx.fillText("仅代表本次模拟面试结果，不构成真实录用承诺。", 90, 1336);

  ctx.font = `500 17px ${FONT_MONO}`;
  ctx.fillStyle = "rgba(226,241,234,0.32)";
  ctx.fillText("PRESSURE CHAMBER · M9", 90, 1376);

  ctx.textAlign = "right";
  ctx.fillText(`SCAN COMPLETE / ${formatDate(data.dateISO)}`, 990, 1376);

  ctx.restore();
}

export function drawShareCard(
  ctx: CanvasRenderingContext2D,
  data: ShareCardData,
  timeMs: number,
) {
  const timeRatio = clamp(timeMs / SHARE_CARD_DURATION_MS, 0, 1);
  const accent = ACCENTS[data.pressureLevel] ?? ACCENTS.standard;

  ctx.save();
  ctx.clearRect(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT);
  drawBackground(ctx, accent, timeRatio);
  drawFrame(ctx, accent, timeRatio);
  drawHeader(ctx, data, accent, timeRatio);
  drawVerdict(ctx, data, accent, timeRatio);
  drawFingerprint(ctx, data, accent, timeRatio);
  drawOffer(ctx, data, accent, timeRatio);
  drawRadar(ctx, data, accent, timeRatio);
  drawChallenge(ctx, data, accent, timeRatio);
  drawFooter(ctx, data, accent, timeRatio);
  ctx.restore();
}