import { buildOpenApi } from '@english-bot/api-contract';
import { readFile, writeFile } from 'node:fs/promises';

/**
 * Выгрузка спецификации: `dump-openapi openapi.json` пишет файл,
 * `dump-openapi --check openapi.json` падает, если файл в репозитории устарел (CI).
 */
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const check = args.includes('--check');
  const file = args.find((a) => !a.startsWith('--')) ?? 'openapi.json';
  const body = `${JSON.stringify(buildOpenApi('1.0.0'), null, 2)}\n`;
  if (check) {
    const current = await readFile(file, 'utf8').catch(() => '');
    if (current !== body) {
      process.stderr.write(
        `${file} устарел: выполните pnpm --filter @english-bot/api openapi:dump\n`,
      );
      process.exit(1);
    }
    process.stdout.write(`${file} актуален\n`);
    return;
  }
  await writeFile(file, body);
  process.stdout.write(`Записан ${file}\n`);
}

void main();
