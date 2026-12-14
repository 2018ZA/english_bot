#!/usr/bin/env node
// Сверяет .env.example с переменными, которые читает код:
//  - ключи envSchema в apps/api/src/config/config.ts;
//  - import.meta.env.VITE_* во фронтендах.
//  - обязательные переменные compose.yaml (`${VAR:?}`).
// Падает, если в .env.example чего-то не хватает или есть переменная, которую никто не читает.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../..', import.meta.url).pathname;

// Подстановки compose.yaml: обязательные (`${VAR:?}`) должны быть в .env.example,
// необязательные (`${VAR:-default}`) там допустимы.
const compose = readFileSync(join(root, 'compose.yaml'), 'utf8');
const composeVars = new Set([...compose.matchAll(/\$\{([A-Z][A-Z0-9_]*)/g)].map((m) => m[1]));
const composeRequired = new Set(
  [...compose.matchAll(/\$\{([A-Z][A-Z0-9_]*):\?/g)].map((m) => m[1]),
);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist') continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

const config = readFileSync(join(root, 'apps/api/src/config/config.ts'), 'utf8');
const schemaBody = config.slice(
  config.indexOf('export const envSchema'),
  config.indexOf('.superRefine'),
);
const required = new Set([...schemaBody.matchAll(/^\s{4}([A-Z][A-Z0-9_]+):/gm)].map((m) => m[1]));

for (const app of ['apps/miniapp', 'apps/admin']) {
  for (const file of [...walk(join(root, app, 'src')), join(root, app, 'vite.config.ts')]) {
    const text = readFileSync(file, 'utf8');
    for (const m of text.matchAll(/(?:import\.meta\.env|process\.env)\.(VITE_[A-Z0-9_]+)/g))
      required.add(m[1]);
  }
}

const example = readFileSync(join(root, '.env.example'), 'utf8');
const declared = new Set([...example.matchAll(/^([A-Z][A-Z0-9_]*)=/gm)].map((m) => m[1]));

const codeVars = new Set(required);
for (const k of composeRequired) required.add(k);
const missing = [...required].filter((k) => !declared.has(k));
const extra = [...declared].filter((k) => !codeVars.has(k) && !composeVars.has(k));
if (missing.length) console.error(`Нет в .env.example: ${missing.join(', ')}`);
if (extra.length) console.error(`Лишние в .env.example (код их не читает): ${extra.join(', ')}`);
if (missing.length || extra.length) process.exit(1);
console.log(
  `.env.example актуален: ${codeVars.size} переменных кода, ${composeRequired.size} обязательных для compose`,
);
