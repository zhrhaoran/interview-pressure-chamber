import { DIMENSION_LABEL, DIMENSIONS, type Dimension } from "../../src/types";

const SIZE = 340;
const CENTER = SIZE / 2;
const RADIUS = 88;
const MAX_SCORE = 5;

function point(index: number, value: number) {
  const angle = (Math.PI * 2 * index) / DIMENSIONS.length - Math.PI / 2;
  const safeValue = Math.min(MAX_SCORE, Math.max(0, value));
  const distance = (safeValue / MAX_SCORE) * RADIUS;
  return {
    x: CENTER + Math.cos(angle) * distance,
    y: CENTER + Math.sin(angle) * distance,
  };
}

function polygonPoints(value: number) {
  return DIMENSIONS.map((_, index) => {
    const { x, y } = point(index, value);
    return `${x},${y}`;
  }).join(" ");
}

export function RadarChart({ data }: { data: Record<Dimension, number> }) {
  const valuePoints = DIMENSIONS.map((dimension, index) => {
    const { x, y } = point(index, data[dimension]);
    return `${x},${y}`;
  }).join(" ");

  return (
    <svg
      className="m7-radar"
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      role="img"
      aria-label={`五维评估：${DIMENSIONS.map((dimension) => `${DIMENSION_LABEL[dimension]} ${data[dimension]} 分`).join("，")}`}
    >
      {[1, 2, 3, 4, 5].map((ring) => (
        <polygon
          className="m7-radar__ring"
          key={ring}
          points={polygonPoints(ring)}
          strokeWidth={ring === MAX_SCORE ? 1.2 : 0.8}
        />
      ))}
      {DIMENSIONS.map((dimension, index) => {
        const end = point(index, MAX_SCORE);
        return <line className="m7-radar__axis" key={dimension} x1={CENTER} y1={CENTER} x2={end.x} y2={end.y} />;
      })}
      <polygon className="m7-radar__value" points={valuePoints} />
      {DIMENSIONS.map((dimension, index) => {
        const valuePoint = point(index, data[dimension]);
        const labelPoint = point(index, MAX_SCORE * 1.42);
        const anchor = Math.abs(labelPoint.x - CENTER) < 6 ? "middle" : labelPoint.x > CENTER ? "start" : "end";
        return (
          <g key={dimension}>
            <circle className="m7-radar__dot" cx={valuePoint.x} cy={valuePoint.y} r="3.5" />
            <text
              className="m7-radar__label"
              x={labelPoint.x}
              y={labelPoint.y}
              textAnchor={anchor}
              dominantBaseline="middle"
            >
              {DIMENSION_LABEL[dimension]}
            </text>
            <text
              className="m7-radar__number"
              x={labelPoint.x}
              y={labelPoint.y + 15}
              textAnchor={anchor}
              dominantBaseline="middle"
            >
              {data[dimension].toFixed(1)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
