/** Интенсивность ячейки тепловой карты по числу уроков: 0, 1, 2–3, 4+ (FE-10). */
export function heatBucket(lessons: number): 0 | 1 | 2 | 3 {
  if (lessons <= 0) return 0;
  if (lessons === 1) return 1;
  if (lessons <= 3) return 2;
  return 3;
}

export interface HeatCell {
  date: string;
  lessons: number;
  bucket: 0 | 1 | 2 | 3;
}

/**
 * Раскладка дней по неделям (столбцы, пн–вс) для тепловой карты.
 * Пустые ячейки до первого дня — null, чтобы дни недели стояли на своих строках.
 */
export function calendarWeeks(days: { date: string; lessons: number }[]): (HeatCell | null)[][] {
  const weeks: (HeatCell | null)[][] = [];
  let week: (HeatCell | null)[] = [];
  days.forEach((day, i) => {
    const weekday = (new Date(`${day.date}T00:00:00Z`).getUTCDay() + 6) % 7; // пн = 0
    if (i === 0) week = Array<HeatCell | null>(weekday).fill(null);
    else if (weekday === 0) {
      weeks.push(week);
      week = [];
    }
    week.push({ date: day.date, lessons: day.lessons, bucket: heatBucket(day.lessons) });
  });
  if (week.length > 0) weeks.push(week);
  return weeks;
}

/** Точность 0..1 → «87%»; null → прочерк. */
export function formatAccuracy(value: number | null, dash: string): string {
  return value === null ? dash : `${Math.round(value * 100)}%`;
}

/** «Красивый» верхний предел оси графика: 10, 20, 50 × 10^n (не меньше 10). */
export function niceMax(value: number): number {
  // Не меньше 10: подпись середины шкалы (max / 2) всегда целая — не «3» вместо 2,5.
  if (value <= 10) return 10;
  const power = 10 ** Math.floor(Math.log10(value));
  for (const step of [1, 2, 5, 10]) if (value <= step * power) return step * power;
  return 10 * power;
}
