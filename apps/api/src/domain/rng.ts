/** Источник случайности; в тестах подменяется детерминированным. */
export type Rng = () => number;

export const defaultRng: Rng = Math.random;

/** Детерминированный генератор (mulberry32) для тестов и воспроизводимых данных. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: readonly T[], rng: Rng = defaultRng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

export function sample<T>(items: readonly T[], count: number, rng: Rng = defaultRng): T[] {
  return shuffle(items, rng).slice(0, count);
}

export function randomInt(min: number, maxInclusive: number, rng: Rng = defaultRng): number {
  return min + Math.floor(rng() * (maxInclusive - min + 1));
}
