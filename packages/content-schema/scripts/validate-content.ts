/**
 * Проверяет все файлы каталога content/ по схеме CNT-01 и межфайловым правилам.
 * Использование: pnpm content:validate
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import {
  type BundleInput,
  type ContentType,
  isContentType,
  parseContentFile,
  validateBundle,
} from '../src/index';

const root = process.argv[2] ?? '../../content';
const files = walk(root).filter((f) => /\.(json|csv)$/.test(f));
const bundle: BundleInput = {};
let failed = false;

for (const file of files) {
  const text = readFileSync(file, 'utf8');
  const type = detectType(file, text);
  if (!type) {
    console.error(`✗ ${relative(root, file)}: не удалось определить тип файла`);
    failed = true;
    continue;
  }
  const parsed = parseContentFile(type, file, text);
  const items = parsed.items.map((i) => i.item);
  (bundle[type] as unknown[] | undefined) = [...((bundle[type] as unknown[]) ?? []), ...items];
  if (parsed.errors.length > 0) {
    failed = true;
    console.error(`✗ ${relative(root, file)} (${type}): ${parsed.errors.length} ошибок`);
    for (const e of parsed.errors.slice(0, 50)) {
      console.error(`   запись ${e.row}, ${e.field}: [${e.code}] ${e.message}`);
    }
  } else {
    console.log(`✓ ${relative(root, file)} (${type}): ${items.length} записей`);
  }
}

const bundleErrors = validateBundle(bundle);
for (const e of bundleErrors)
  console.error(`✗ межфайловая проверка: запись ${e.row}, ${e.field}: ${e.message}`);
if (bundleErrors.length > 0) failed = true;
if (failed) process.exit(1);
console.log('Контент валиден');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

function detectType(file: string, text: string): ContentType | null {
  if (file.endsWith('.json')) {
    try {
      const t = (JSON.parse(text) as { type?: string }).type;
      if (t && isContentType(t)) return t;
    } catch {
      return null;
    }
  }
  const dirName = file.split('/').at(-2) ?? '';
  const map: Record<string, ContentType> = {
    words: 'words',
    topics: 'topics',
    grammar: 'grammar',
    placement: 'placement',
  };
  return map[dirName] ?? null;
}
