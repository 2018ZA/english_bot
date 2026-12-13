import 'reflect-metadata';
import { type ContentType, isContentType } from '@english-bot/content-schema';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { createDb, createPool } from '../infra/database';
import { ContentImporter, contentCounts } from '../modules/admin/content-importer';

/** Порядок важен: темы ссылаются на слова. */
const ORDER: ContentType[] = ['words', 'topics', 'grammar', 'placement'];
export const DEFAULT_CONTENT_DIR = path.resolve(__dirname, '../../../../content');

/**
 * Импорт каталога контента из командной строки (CNT-01). Без --apply — только проверка (dry run).
 *   import-content [--apply] [--dir content] [--only words,topics]
 * Озвучка ставится в очередь при импорте через админку; здесь аудио не генерируется.
 */
export async function importDirectory(
  databaseUrl: string,
  opts: { dir: string; apply: boolean; only?: ContentType[] },
  log: (msg: string) => void,
): Promise<boolean> {
  const pool = createPool(databaseUrl, 2);
  const importer = new ContentImporter(createDb(pool));
  let ok = true;
  try {
    for (const type of ORDER) {
      if (opts.only && !opts.only.includes(type)) continue;
      const dir = path.join(opts.dir, type);
      const files = (await readdir(dir).catch(() => [] as string[]))
        .filter((f) => /\.(json|csv)$/i.test(f))
        .sort();
      for (const file of files) {
        const text = await readFile(path.join(dir, file), 'utf8');
        const r = await importer.run(type, file, text, !opts.apply);
        const c = r.counts;
        log(
          `${type}/${file}: ${r.status} — создано ${c.created}, обновлено ${c.updated}, без изменений ${c.unchanged}, ошибок ${c.errors}`,
        );
        for (const e of r.errors.slice(0, 50)) log(`  строка ${e.row}, ${e.field}: ${e.message}`);
        if (r.status === 'failed') ok = false;
      }
    }
    if (opts.apply) log(`В базе: ${JSON.stringify(await contentCounts(createDb(pool)))}`);
    return ok;
  } finally {
    await pool.end();
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const valueOf = (flag: string) => {
    const i = args.indexOf(flag);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const only = valueOf('--only')?.split(',').filter(isContentType);
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL не задан');
  const ok = await importDirectory(
    url,
    {
      dir: path.resolve(valueOf('--dir') ?? DEFAULT_CONTENT_DIR),
      apply: args.includes('--apply'),
      only,
    },
    (m) => process.stdout.write(`${m}\n`),
  );
  if (!ok) process.exit(1);
}

if (require.main === module) {
  main().catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  });
}
