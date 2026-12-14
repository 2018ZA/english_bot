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

/** Индексы подписей оси X: не больше `max` штук, первая и последняя всегда. */
export function labelIndexes(length: number, max = 8): Set<number> {
  if (length <= max) return new Set(Array.from({ length }, (_, i) => i));
  const step = Math.ceil(length / max);
  const last = length - 1;
  const out = new Set<number>();
  // Подпись рядом с последней убираем, чтобы они не слипались.
  for (let i = 0; i < length; i += step) if (last - i >= step / 2) out.add(i);
  out.add(0);
  out.add(last);
  return out;
}

export const compact = new Intl.NumberFormat('ru-RU', {
  notation: 'compact',
  maximumFractionDigits: 1,
});
