import { niceMax } from '../../lib/stats';

/**
 * Столбчатый график XP по дням на чистом SVG (FE-10). Загружается лениво: в бандл
 * первого экрана не входит. Подписи — первый и последний день и каждый 7-й.
 */
export default function XpChart({
  data,
  label,
}: {
  data: { date: string; xp: number }[];
  label: string;
}) {
  const width = 320;
  const height = 140;
  const pad = { top: 8, right: 4, bottom: 20, left: 28 };
  const max = niceMax(Math.max(0, ...data.map((d) => d.xp)));
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const slot = data.length > 0 ? innerW / data.length : innerW;
  const bar = Math.max(2, slot * 0.7);
  const showLabel = (i: number) =>
    data.length <= 7 || i === 0 || i === data.length - 1 || i % 7 === 0;
  const total = data.reduce((sum, d) => sum + d.xp, 0);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-auto w-full"
      role="img"
      aria-label={`${label}: ${total} XP`}
      data-testid="xp-chart"
    >
      {[0, 0.5, 1].map((f) => {
        const y = pad.top + innerH * (1 - f);
        return (
          <g key={f}>
            <line
              x1={pad.left}
              x2={width - pad.right}
              y1={y}
              y2={y}
              className="stroke-hint/30"
              strokeWidth={1}
            />
            <text x={pad.left - 4} y={y + 3} textAnchor="end" className="fill-hint text-[9px]">
              {Math.round(max * f)}
            </text>
          </g>
        );
      })}
      {data.map((d, i) => {
        const h = (d.xp / max) * innerH;
        const x = pad.left + slot * i + (slot - bar) / 2;
        return (
          <g key={d.date}>
            <rect
              x={x}
              y={pad.top + innerH - h}
              width={bar}
              height={h}
              rx={2}
              className="fill-button"
            >
              <title>{`${d.date}: ${d.xp} XP`}</title>
            </rect>
            {showLabel(i) && (
              <text
                x={x + bar / 2}
                y={height - 6}
                textAnchor="middle"
                className="fill-hint text-[9px]"
              >
                {d.date.slice(8, 10)}.{d.date.slice(5, 7)}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
