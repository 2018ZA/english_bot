#!/usr/bin/env node
// Проверка бюджета бандла (ТЗ: первый экран Mini App ≤ 250 КБ gzip).
// Считает gzip-размер JS и CSS, которые index.html загружает при старте (entry + modulepreload),
// без ленивых чанков. Использование: node check-bundle-size.mjs <dist> <лимит КБ>
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const [dist = 'dist', limitArg = '250'] = process.argv.slice(2);
const limitKb = Number(limitArg);
const indexPath = join(dist, 'index.html');
if (!existsSync(indexPath)) {
  console.error(`Нет ${indexPath}: сначала соберите приложение (pnpm build).`);
  process.exit(2);
}

const html = readFileSync(indexPath, 'utf8');
const assets = new Set();
for (const m of html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)) {
  const url = m[1];
  if (/^https?:\/\//.test(url)) continue; // telegram-web-app.js грузится с CDN Telegram
  assets.add(url.replace(/^.*?assets\//, 'assets/'));
}

let total = 0;
const rows = [];
for (const asset of assets) {
  const size = gzipSync(readFileSync(join(dist, asset)), { level: 9 }).length;
  total += size;
  rows.push([asset, size]);
}
rows.sort((a, b) => b[1] - a[1]);
for (const [asset, size] of rows)
  console.log(`${(size / 1024).toFixed(1).padStart(8)} КБ  ${asset}`);
const totalKb = total / 1024;
console.log(`${totalKb.toFixed(1).padStart(8)} КБ  итого (лимит ${limitKb} КБ gzip)`);
if (totalKb > limitKb) {
  console.error(`Бюджет превышен на ${(totalKb - limitKb).toFixed(1)} КБ`);
  process.exit(1);
}
