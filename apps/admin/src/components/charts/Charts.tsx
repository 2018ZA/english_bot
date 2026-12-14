import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { compact, niceTicks, placeLabels, tickFormat } from './scale';

export interface Series {
  key: string;
  label: string;
  color: string;
  dashed?: boolean;
  values: (number | null)[];
}

/** Ширина до первого измерения и в средах без ResizeObserver (тесты). */
const DEFAULT_W = 720;
const PAD = { top: 12, right: 12, bottom: 28, left: 44 };

/** Легенда: при двух и более рядах цвет никогда не единственный носитель смысла. */
export function Legend({ items }: { items: { label: string; color: string; dashed?: boolean }[] }) {
  if (items.length < 2) return null;
  return (
    <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <svg width="18" height="8" aria-hidden>
            <line
              x1="1"
              x2="17"
              y1="4"
              y2="4"
              stroke={i.color}
              strokeWidth="2"
              strokeDasharray={i.dashed ? '4 3' : undefined}
              strokeLinecap="round"
            />
          </svg>
          {i.label}
        </li>
      ))}
    </ul>
  );
}

/**
 * Ширина контейнера в пикселях: viewBox графика совпадает с ней, поэтому текст осей всегда
 * 11 px, а не растягивается вместе с SVG на широком экране и не мельчит на узком.
 */
function useChartWidth(): [RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(DEFAULT_W);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const w = Math.round(entry?.contentRect.width ?? 0);
      if (w > 0) setWidth(w);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

function Tooltip({
  x,
  chartWidth,
  width,
  children,
}: {
  x: number;
  chartWidth: number;
  width: number;
  children: ReactNode;
}) {
  const left = Math.min(Math.max(0, (x / chartWidth) * 100), 100);
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute top-0 z-10 min-w-36 rounded-md border border-line bg-panel px-2.5 py-1.5 text-xs shadow-lg"
      style={{
        left: `${left}%`,
        transform: `translateX(${left > 60 ? '-105%' : '5%'})`,
        maxWidth: width,
      }}
    >
      {children}
    </div>
  );
}

function Axis({ ticks, y, x1 }: { ticks: number[]; y: (v: number) => number; x1: number }) {
  const label = tickFormat(ticks);
  return (
    <g>
      {ticks.map((t) => (
        <g key={t}>
          <line
            x1={PAD.left}
            x2={x1}
            y1={y(t)}
            y2={y(t)}
            stroke="rgb(var(--line))"
            strokeWidth={t === 0 ? 1.5 : 1}
          />
          <text
            x={PAD.left - 6}
            y={y(t) + 4}
            textAnchor="end"
            fontSize="11"
            fill="rgb(var(--muted))"
          >
            {label(t)}
          </text>
        </g>
      ))}
    </g>
  );
}

function XLabels({ labels, x, y }: { labels: string[]; x: (i: number) => number; y: number }) {
  const shown = placeLabels(labels, x);
  return (
    <g>
      {labels.map((l, i) =>
        shown.has(i) ? (
          <text
            key={i}
            x={x(i)}
            y={y}
            textAnchor={i === 0 ? 'start' : i === labels.length - 1 ? 'end' : 'middle'}
            fontSize="11"
            fill="rgb(var(--muted))"
          >
            {l}
          </text>
        ) : null,
      )}
    </g>
  );
}

/**
 * Линейный график с перекрестием и подсказкой (ADM-07, ADM-08). Ряд сравнения рисуется
 * пунктиром; значения в подсказке — цветом текста, цвет ряда только у маркера.
 */
export function LineChart({
  labels,
  series,
  height = 220,
  format = (v: number) => compact.format(v),
  ariaLabel,
  testId,
}: {
  labels: string[];
  series: Series[];
  height?: number;
  format?: (v: number) => string;
  ariaLabel: string;
  testId?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [ref, W] = useChartWidth();
  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const ticks = niceTicks(Math.min(0, ...all), Math.max(1, ...all));
  const lo = ticks[0] ?? 0;
  const hi = ticks.at(-1) ?? 1;
  const innerH = height - PAD.top - PAD.bottom;
  const innerW = W - PAD.left - PAD.right;
  const x = (i: number) =>
    PAD.left + (labels.length <= 1 ? innerW / 2 : (i / (labels.length - 1)) * innerW);
  const y = (v: number) => PAD.top + innerH - ((v - lo) / (hi - lo)) * innerH;
  const path = (values: (number | null)[]) =>
    values.reduce(
      (d, v, i) =>
        v === null
          ? d
          : `${d}${d && values[i - 1] !== null ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`,
      '',
    );

  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * innerW;
    setHover(
      Math.max(0, Math.min(labels.length - 1, Math.round((px / innerW) * (labels.length - 1)))),
    );
  };

  return (
    <div className="relative" data-testid={testId} ref={ref}>
      <Legend items={series} />
      <svg
        viewBox={`0 0 ${W} ${height}`}
        className="h-auto w-full"
        role="img"
        aria-label={ariaLabel}
      >
        <Axis ticks={ticks} y={y} x1={W - PAD.right} />
        {series.map((s) => (
          <path
            key={s.key}
            d={path(s.values)}
            fill="none"
            stroke={s.color}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
            strokeDasharray={s.dashed ? '6 4' : undefined}
          />
        ))}
        {series.map((s) =>
          s.values.length === 1 && s.values[0] !== null ? (
            <circle
              key={`${s.key}-dot`}
              cx={x(0)}
              cy={y(s.values[0] as number)}
              r={4}
              fill={s.color}
            />
          ) : null,
        )}
        <XLabels labels={labels} x={x} y={height - 8} />
        {hover !== null && (
          <g>
            <line
              x1={x(hover)}
              x2={x(hover)}
              y1={PAD.top}
              y2={PAD.top + innerH}
              stroke="rgb(var(--muted))"
              strokeWidth={1}
              strokeDasharray="2 3"
            />
            {series.map((s) => {
              const v = s.values[hover];
              return v === null || v === undefined ? null : (
                <circle
                  key={s.key}
                  cx={x(hover)}
                  cy={y(v)}
                  r={4.5}
                  fill={s.color}
                  stroke="rgb(var(--panel))"
                  strokeWidth={2}
                />
              );
            })}
          </g>
        )}
        <rect
          x={PAD.left}
          y={PAD.top}
          width={innerW}
          height={innerH}
          fill="transparent"
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
        />
      </svg>
      {hover !== null && (
        <Tooltip x={x(hover)} chartWidth={W} width={260}>
          <p className="mb-1 font-semibold">{labels[hover]}</p>
          {series.map((s) => (
            <p key={s.key} className="flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-full" style={{ background: s.color }} />
              <span className="text-muted">{s.label}:</span>
              <span className="tabular-nums">
                {s.values[hover] === null || s.values[hover] === undefined
                  ? '—'
                  : format(s.values[hover] as number)}
              </span>
            </p>
          ))}
        </Tooltip>
      )}
    </div>
  );
}

/** Столбцы одного ряда (распределение по часу или дню недели), подсказка на каждом столбце. */
export function BarChart({
  labels,
  values,
  color = 'var(--series-1)',
  height = 200,
  ariaLabel,
  valueLabel,
  testId,
}: {
  labels: string[];
  values: number[];
  color?: string;
  height?: number;
  ariaLabel: string;
  valueLabel: string;
  testId?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [ref, W] = useChartWidth();
  const ticks = niceTicks(0, Math.max(1, ...values));
  const hi = ticks.at(-1) ?? 1;
  const innerH = height - PAD.top - PAD.bottom;
  const innerW = W - PAD.left - PAD.right;
  const slot = innerW / Math.max(1, values.length);
  const bar = Math.max(2, slot - 2);
  const y = (v: number) => PAD.top + innerH - (v / hi) * innerH;
  return (
    <div className="relative" data-testid={testId} ref={ref}>
      <svg
        viewBox={`0 0 ${W} ${height}`}
        className="h-auto w-full"
        role="img"
        aria-label={ariaLabel}
      >
        <Axis ticks={ticks} y={y} x1={W - PAD.right} />
        {values.map((v, i) => {
          const x = PAD.left + slot * i + 1;
          const h = Math.max(0, PAD.top + innerH - y(v));
          return (
            <g key={i} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
              <rect
                x={PAD.left + slot * i}
                y={PAD.top}
                width={slot}
                height={innerH}
                fill="transparent"
              />
              {h > 0 && (
                <path
                  d={roundedTop(x, y(v), bar, h, 4)}
                  fill={color}
                  opacity={hover === null || hover === i ? 1 : 0.55}
                />
              )}
            </g>
          );
        })}
        <XLabels labels={labels} x={(i) => PAD.left + slot * i + slot / 2} y={height - 8} />
      </svg>
      {hover !== null && (
        <Tooltip x={PAD.left + slot * hover + slot / 2} chartWidth={W} width={200}>
          <p className="font-semibold">{labels[hover]}</p>
          <p>
            <span className="text-muted">{valueLabel}:</span>{' '}
            <span className="tabular-nums">{compact.format(values[hover] ?? 0)}</span>
          </p>
        </Tooltip>
      )}
    </div>
  );
}

/** Прямоугольник со скруглёнными углами только у конца данных (верх), основание прямое. */
function roundedTop(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

function roundedBottom(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y}V${y + h - rr}Q${x},${y + h} ${x + rr},${y + h}H${x + w - rr}Q${x + w},${y + h} ${x + w},${y + h - rr}V${y}Z`;
}

export interface FlowPoint {
  label: string;
  new: number;
  returned: number;
  churned: number;
  net: number;
}

/**
 * «Движение аудитории» (ADM-09): новые и вернувшиеся вверх (стопкой, с зазором 2 px),
 * ушедшие вниз, чистый прирост — линией.
 */
export function FlowChart({
  points,
  names,
  height = 240,
  ariaLabel,
  testId,
}: {
  points: FlowPoint[];
  names: { new: string; returned: string; churned: string; net: string };
  height?: number;
  ariaLabel: string;
  testId?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [ref, W] = useChartWidth();
  const ticks = niceTicks(
    Math.min(0, ...points.map((p) => -p.churned), ...points.map((p) => p.net)),
    Math.max(1, ...points.map((p) => p.new + p.returned)),
  );
  const lo = ticks[0] ?? 0;
  const hi = ticks.at(-1) ?? 1;
  const innerH = height - PAD.top - PAD.bottom;
  const innerW = W - PAD.left - PAD.right;
  const slot = innerW / Math.max(1, points.length);
  const bar = Math.max(2, Math.min(28, slot - 2));
  const y = (v: number) => PAD.top + innerH - ((v - lo) / (hi - lo)) * innerH;
  const cx = (i: number) => PAD.left + slot * i + slot / 2;
  const net = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${cx(i).toFixed(1)},${y(p.net).toFixed(1)}`)
    .join('');
  const hovered = hover === null ? undefined : points[hover];
  const legend = [
    { label: names.new, color: 'var(--series-1)' },
    { label: names.returned, color: 'var(--series-2)' },
    { label: names.churned, color: 'var(--series-3)' },
    { label: names.net, color: 'var(--series-ink)' },
  ];
  return (
    <div className="relative" data-testid={testId} ref={ref}>
      <Legend items={legend} />
      <svg
        viewBox={`0 0 ${W} ${height}`}
        className="h-auto w-full"
        role="img"
        aria-label={ariaLabel}
      >
        <Axis ticks={ticks} y={y} x1={W - PAD.right} />
        {points.map((p, i) => {
          const x = cx(i) - bar / 2;
          const zero = y(0);
          const hNew = zero - y(p.new);
          const hRet = zero - y(p.returned);
          const hChurn = y(-p.churned) - zero;
          const gap = hNew > 0 && hRet > 0 ? 2 : 0;
          return (
            <g
              key={i}
              onPointerEnter={() => setHover(i)}
              onPointerLeave={() => setHover(null)}
              opacity={hover === null || hover === i ? 1 : 0.6}
            >
              <rect
                x={PAD.left + slot * i}
                y={PAD.top}
                width={slot}
                height={innerH}
                fill="transparent"
              />
              {hNew > 0 && (
                <path
                  d={
                    hRet > 0
                      ? `M${x},${zero}h${bar}v${-hNew}h${-bar}Z`
                      : roundedTop(x, zero - hNew, bar, hNew, 4)
                  }
                  fill="var(--series-1)"
                />
              )}
              {hRet > 0 && (
                <path
                  d={roundedTop(x, zero - hNew - gap - hRet, bar, Math.max(0, hRet - 0), 4)}
                  fill="var(--series-2)"
                />
              )}
              {hChurn > 0 && (
                <path d={roundedBottom(x, zero, bar, hChurn, 4)} fill="var(--series-3)" />
              )}
            </g>
          );
        })}
        <path
          d={net}
          fill="none"
          stroke="var(--series-ink)"
          strokeWidth={2}
          strokeLinejoin="round"
        />
        <XLabels labels={points.map((p) => p.label)} x={cx} y={height - 8} />
      </svg>
      {hover !== null && hovered && (
        <Tooltip x={cx(hover)} chartWidth={W} width={240}>
          <p className="mb-1 font-semibold">{hovered.label}</p>
          {(['new', 'returned', 'churned', 'net'] as const).map((k, idx) => (
            <p key={k} className="flex items-center gap-1.5">
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ background: legend[idx]?.color }}
              />
              <span className="text-muted">{names[k]}:</span>
              <span className="tabular-nums">{compact.format(hovered[k])}</span>
            </p>
          ))}
        </Tooltip>
      )}
    </div>
  );
}

/** Ступень последовательной шкалы (один оттенок, светлое → тёмное) для доли 0..1. */
export function seqColor(share: number | null): string {
  if (share === null) return 'transparent';
  const step = share <= 0 ? 0 : Math.min(6, 1 + Math.floor(share * 6));
  return `var(--seq-${step})`;
}

/** Тепловая карта 7 × 24 «день недели × час» (ADM-08): 168 ячеек. */
export function Heatmap({
  matrix,
  rowLabels,
  ariaLabel,
  valueLabel,
  testId,
}: {
  matrix: number[][];
  rowLabels: string[];
  ariaLabel: string;
  valueLabel: string;
  testId?: string;
}) {
  const [hover, setHover] = useState<{ r: number; c: number } | null>(null);
  const max = Math.max(1, ...matrix.flat());
  const cell = 26;
  const left = 28;
  const top = 16;
  const width = left + 24 * cell;
  const height = top + matrix.length * cell;
  return (
    <div className="relative overflow-x-auto" data-testid={testId}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full min-w-[560px]"
        role="img"
        aria-label={ariaLabel}
      >
        {Array.from({ length: 24 }, (_, h) =>
          h % 3 === 0 ? (
            <text
              key={h}
              x={left + h * cell + cell / 2}
              y={11}
              textAnchor="middle"
              fontSize="10"
              fill="rgb(var(--muted))"
            >
              {h}
            </text>
          ) : null,
        )}
        {matrix.map((row, r) => (
          <g key={r}>
            <text x={0} y={top + r * cell + cell / 2 + 4} fontSize="11" fill="rgb(var(--muted))">
              {rowLabels[r]}
            </text>
            {row.map((v, c) => (
              <rect
                key={c}
                data-cell
                x={left + c * cell + 1}
                y={top + r * cell + 1}
                width={cell - 2}
                height={cell - 2}
                rx={3}
                fill={seqColor(v / max)}
                stroke={hover?.r === r && hover.c === c ? 'rgb(var(--text))' : 'none'}
                strokeWidth={2}
                onPointerEnter={() => setHover({ r, c })}
                onPointerLeave={() => setHover(null)}
              />
            ))}
          </g>
        ))}
      </svg>
      {hover && (
        <Tooltip x={left + hover.c * cell} chartWidth={width} width={200}>
          <p className="font-semibold">
            {rowLabels[hover.r]}, {String(hover.c).padStart(2, '0')}:00
          </p>
          <p>
            <span className="text-muted">{valueLabel}:</span>{' '}
            <span className="tabular-nums">{compact.format(matrix[hover.r]?.[hover.c] ?? 0)}</span>
          </p>
        </Tooltip>
      )}
    </div>
  );
}

/** Воронка: горизонтальные полосы одной шкалы, подписи — цветом текста (ADM-04). */
export function Funnel({
  steps,
  testId,
}: {
  steps: { label: string; count: number; conversion: string | null }[];
  testId?: string;
}) {
  const max = Math.max(1, ...steps.map((s) => s.count));
  return (
    <ol className="space-y-2" data-testid={testId}>
      {steps.map((s, i) => (
        <li
          key={s.label}
          className="grid grid-cols-[minmax(110px,160px)_1fr_auto] items-center gap-2 text-sm"
        >
          <span className="truncate text-muted">{s.label}</span>
          <span className="h-5 rounded-r bg-bg">
            <span
              className="block h-5 rounded-r"
              style={{
                width: `${(s.count / max) * 100}%`,
                background: `var(--seq-${Math.max(3, 6 - i)})`,
              }}
            />
          </span>
          <span className="w-24 text-right tabular-nums">
            {compact.format(s.count)}
            {s.conversion && <span className="ml-1 text-xs text-muted">{s.conversion}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}
