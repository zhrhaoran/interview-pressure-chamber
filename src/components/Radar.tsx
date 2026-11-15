import { DIMENSIONS, DIMENSION_LABEL, type Dimension } from "../types";

const SIZE = 280;
const CX = SIZE / 2;
const CY = SIZE / 2 + 4;
const R = 88;
const MAX = 5;

function point(index: number, value: number) {
  const angle = (Math.PI * 2 * index) / DIMENSIONS.length - Math.PI / 2;
  const r = (value / MAX) * R;
  return [CX + Math.cos(angle) * r, CY + Math.sin(angle) * r] as const;
}

export function Radar({ data, active }: { data: Record<Dimension, number>; active?: Dimension }) {
  const ringPath = (scale: number) =>
    DIMENSIONS.map((_, i) => point(i, scale).join(",")).join(" ");

  const shape = DIMENSIONS.map((d, i) => point(i, data[d]).join(",")).join(" ");

  return (
    <svg
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      className="h-auto w-full max-w-[300px]"
      role="img"
      aria-label={
        "五维评估：" + DIMENSIONS.map((d) => `${DIMENSION_LABEL[d]} ${data[d]} 分`).join("，")
      }
    >
      {[1, 2, 3, 4, 5].map((s) => (
        <polygon
          key={s}
          points={ringPath(s)}
          fill="none"
          stroke="var(--color-rule)"
          strokeWidth={s === 5 ? 1.2 : 0.8}
        />
      ))}
      {DIMENSIONS.map((_, i) => {
        const [x, y] = point(i, MAX);
        return <line key={i} x1={CX} y1={CY} x2={x} y2={y} stroke="var(--color-rule)" strokeWidth={0.8} />;
      })}

      <polygon points={shape} fill="color-mix(in srgb, var(--color-signal) 16%, transparent)" />
      <polygon points={shape} fill="none" stroke="var(--color-signal)" strokeWidth={1.6} />

      {DIMENSIONS.map((d, i) => {
        const [x, y] = point(i, data[d]);
        const on = d === active;
        return <circle key={d} cx={x} cy={y} r={on ? 4.5 : 2.6} fill={on ? "var(--color-ink)" : "var(--color-signal)"} />;
      })}

      {DIMENSIONS.map((d, i) => {
        const [x, y] = point(i, MAX * 1.34);
        const anchor = Math.abs(x - CX) < 6 ? "middle" : x > CX ? "start" : "end";
        return (
          <g key={d}>
            <text
              x={x}
              y={y}
              textAnchor={anchor}
              dominantBaseline="middle"
              className="fill-ink"
              style={{ fontSize: 12, fontWeight: d === active ? 700 : 400 }}
            >
              {DIMENSION_LABEL[d]}
            </text>
            <text
              x={x}
              y={y + 14}
              textAnchor={anchor}
              dominantBaseline="middle"
              className="fill-faint"
              style={{ fontSize: 11, fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums" }}
            >
              {data[d].toFixed(1)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
