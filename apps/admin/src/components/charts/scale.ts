/** «Красивые» деления оси: шаг 1, 2, 2,5 или 5 × 10^n, от нуля (или от минимума < 0). */
export function niceTicks(min: number, max: number, count = 4): number[] {
  const lo = Math.min(0, min);
  const hi = Math.max(0, max);
  if (hi === lo) return [0, 1];
  const raw = (hi - lo) / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((s) => s * power >= raw) ?? 10) * power;
  const start = Math.floor(lo / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= hi + step * 0.5; v += step) ticks.push(Number(v.toPrecision(12)));
  if ((ticks.at(-1) ?? 0) < hi) ticks.push(Number(((ticks.at(-1) ?? 0) + step).toPrecision(12)));
  return ticks;
}

export const compact = new Intl.NumberFormat('ru-RU', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

/** Примерная ширина подписи шрифтом 11 px: для расстановки без наложений. */
export function textWidth(text: string, fontSize = 11): number {
  return text.length * fontSize * 0.58;
}

/**
 * Подписи оси X без наложений (ADM-07): первая и последняя видны всегда, остальные — слева
 * направо, пока не налезают на соседей. `x` — позиции, первая подпись выровнена по началу,
 * последняя — по концу, остальные — по центру.
 */
export function placeLabels(labels: string[], x: (i: number) => number, gap = 10): Set<number> {
  const n = labels.length;
  if (n === 0) return new Set();
  const box = (i: number): [number, number] => {
    const w = textWidth(labels[i] ?? '');
    const at = x(i);
    if (i === 0) return [at, at + w];
    if (i === n - 1) return [at - w, at];
    return [at - w / 2, at + w / 2];
  };
  const kept: number[] = [0];
  const last = n - 1;
  const lastBox = box(last);
  for (let i = 1; i < last; i++) {
    const prev = box(kept[kept.length - 1] as number);
    const cur = box(i);
    if (cur[0] >= prev[1] + gap && cur[1] + gap <= lastBox[0]) kept.push(i);
  }
  // Средние подписи уже не налезают на последнюю; конфликт возможен только у первой с последней.
  if (last > 0 && lastBox[0] >= box(kept[kept.length - 1] as number)[1] + gap) kept.push(last);
  return new Set(kept);
}

/**
 * Формат подписей оси: столько знаков после запятой, сколько нужно делениям (0,25 — не «0,3»),
 * большие значения — компактно (12 тыс.).
 */
export function tickFormat(ticks: number[]): (v: number) => string {
  const decimals = Math.min(
    3,
    Math.max(0, ...ticks.map((t) => (String(t).split('.')[1] ?? '').length)),
  );
  if (decimals === 0) return (v) => compact.format(v);
  const fmt = new Intl.NumberFormat('ru-RU', {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  });
  return (v) => fmt.format(v);
}
