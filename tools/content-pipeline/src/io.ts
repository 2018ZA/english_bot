import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';

/** Построчное чтение файла (в том числе `.gz`) без загрузки целиком в память. */
export async function* readLines(path: string): AsyncGenerator<string> {
  const raw = createReadStream(path);
  const input = path.endsWith('.gz') ? raw.pipe(createGunzip()) : raw;
  const rl = createInterface({ input, crlfDelay: Infinity });
  for await (const line of rl) yield line;
}

export function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

/** JSON с отступом 2 и переводом строки в конце: стабильный diff в git. */
export function writeJson(path: string, value: unknown): void {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

export async function sha256File(path: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return hash.digest('hex');
}

export interface LockedSource {
  name: string;
  version: string | null;
  url: string;
  license: string;
  /** Дата загрузки или выгрузки дампа (YYYY-MM-DD). */
  downloaded_at: string | null;
  /** Хеши входных файлов: имя файла → sha256. Пусто, пока источник не скачан. */
  files: Record<string, string>;
}

export type SourcesLock = Record<string, LockedSource>;

export function readLock(path: string): SourcesLock {
  return existsSync(path) ? readJson<SourcesLock>(path) : {};
}

/**
 * Сверяет хеши входов с `sources.lock.json` (воспроизводимость CNT-02). Возвращает список
 * расхождений; с `update = true` записывает новые хеши вместо ошибки.
 */
export async function verifyInputs(
  lock: SourcesLock,
  source: string,
  paths: string[],
  update: boolean,
): Promise<string[]> {
  const entry = lock[source];
  if (!entry) return [`В sources.lock.json нет источника "${source}"`];
  const problems: string[] = [];
  for (const path of paths) {
    const name = path.split('/').pop() as string;
    const actual = await sha256File(path);
    const expected = entry.files[name];
    if (update) entry.files[name] = actual;
    else if (!expected)
      problems.push(`${source}/${name}: хеш не зафиксирован (запустите с --update-lock)`);
    else if (expected !== actual)
      problems.push(`${source}/${name}: хеш не совпадает с sources.lock.json`);
  }
  return problems;
}
