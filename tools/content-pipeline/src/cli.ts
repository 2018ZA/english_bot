/**
 * Контент-пайплайн (эпик CNT). Использование:
 *   pnpm pipeline words    --cefrj <csv> --kaikki <jsonl[.gz]> [--freq <txt>] --out <draft.json>
 *   pnpm pipeline examples --words <draft.json> --cefrj <csv> --tatoeba <dir> --out <draft.json>
 *   pnpm pipeline export   --words <draft.json> [--base <words.json>] --out <words.json>
 * Общие опции: --report <path> (отчёт JSON), --lock <path>, --update-lock.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import type { WordItem } from '@english-bot/content-schema';
import { levelIndex, parseCefrj } from './cefrj';
import { addExamples } from './examples';
import { exportWords } from './export';
import { readJson, readLines, readLock, verifyInputs, writeJson, type SourcesLock } from './io';
import { buildDictIndex, dictKey } from './kaikki';
import { loadTatoeba } from './tatoeba';
import type { WordDraft } from './types';
import { buildWords, parseFrequencyList } from './words';

interface DraftFile {
  type: 'words-draft';
  items: WordDraft[];
}

const DEFAULT_LOCK = join(dirname(fileURLToPath(import.meta.url)), '..', 'sources.lock.json');

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    cefrj: { type: 'string' },
    kaikki: { type: 'string' },
    freq: { type: 'string' },
    tatoeba: { type: 'string' },
    words: { type: 'string' },
    base: { type: 'string' },
    out: { type: 'string' },
    report: { type: 'string' },
    lock: { type: 'string', default: DEFAULT_LOCK },
    'update-lock': { type: 'boolean', default: false },
  },
});

// pnpm запускает скрипт в каталоге пакета; пути считаем от каталога, откуда его вызвали.
const cwd = process.env.INIT_CWD ?? process.cwd();
const path = (value: string) => resolve(cwd, value);

function required(name: keyof typeof values): string {
  const value = values[name];
  if (typeof value !== 'string' || !value) fail(`Не задан параметр --${name}`);
  return path(value as string);
}

function fail(message: string): never {
  console.error(`✗ ${message}`);
  process.exit(1);
}

async function checkLock(lock: SourcesLock, source: string, paths: string[]): Promise<void> {
  const problems = await verifyInputs(lock, source, paths, values['update-lock'] === true);
  if (problems.length > 0) fail(problems.join('\n  '));
}

function finish(out: string, data: unknown, report: unknown, lock?: SourcesLock): void {
  writeJson(out, data);
  if (values.report) writeJson(path(values.report), report);
  if (lock && values['update-lock']) writeJson(path(values.lock as string), lock);
  console.log(JSON.stringify(report, null, 2));
  console.log(`✓ ${out}`);
}

async function commandWords(): Promise<void> {
  const cefrjPath = required('cefrj');
  const kaikkiPath = required('kaikki');
  const lock = readLock(path(values.lock as string));
  await checkLock(lock, 'cefrj', [cefrjPath]);
  await checkLock(lock, 'kaikki', [kaikkiPath]);

  const { entries } = parseCefrj(readFileSync(cefrjPath, 'utf8'));
  const wanted = new Set(entries.map((e) => dictKey(e.headword, e.pos)));
  const { index, badLines } = await buildDictIndex(readLines(kaikkiPath), wanted);
  if (badLines > 0) console.warn(`! kaikki: ${badLines} строк не разобрано`);

  const frequency = values.freq
    ? parseFrequencyList(readFileSync(path(values.freq), 'utf8'))
    : undefined;
  const { items, report } = buildWords(entries, index, {
    frequency,
    cefrjVersion: lock.cefrj?.version ?? null,
    kaikkiDumpDate: lock.kaikki?.downloaded_at ?? null,
  });
  finish(required('out'), { type: 'words-draft', items } satisfies DraftFile, report, lock);
}

async function commandExamples(): Promise<void> {
  const dir = required('tatoeba');
  const file = (name: string) => join(dir, name);
  const optional = (name: string) => (existsSync(file(name)) ? readLines(file(name)) : undefined);
  const lock = readLock(path(values.lock as string));
  const inputs = ['sentences_detailed.csv', 'links.csv', 'sentences_CC0.csv', 'tags.csv']
    .map(file)
    .filter(existsSync);
  await checkLock(lock, 'tatoeba', inputs);

  const draft = readJson<DraftFile>(required('words'));
  const { entries } = parseCefrj(readFileSync(required('cefrj'), 'utf8'));
  const corpus = await loadTatoeba({
    sentences: readLines(file('sentences_detailed.csv')),
    links: readLines(file('links.csv')),
    cc0: optional('sentences_CC0.csv'),
    tags: optional('tags.csv'),
  });
  const { items, report } = addExamples(
    draft.items,
    corpus.pairs,
    levelIndex(entries),
    corpus.licenseFilteredOut,
  );
  finish(required('out'), { type: 'words-draft', items } satisfies DraftFile, report, lock);
}

function commandExport(): void {
  const draft = readJson<DraftFile>(required('words'));
  const base = values.base ? readJson<{ items: WordItem[] }>(path(values.base)).items : [];
  const { file, report } = exportWords(draft.items, base);
  finish(required('out'), file, report);
  if (report.invalid.length > 0) fail(`${report.invalid.length} записей не прошли схему CNT-01`);
}

const commands: Record<string, () => void | Promise<void>> = {
  words: commandWords,
  examples: commandExamples,
  export: commandExport,
};

const command = commands[positionals[0] ?? ''];
if (!command) fail('Команда: words | examples | export (см. tools/content-pipeline/README.md)');
await command();
