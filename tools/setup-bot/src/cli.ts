/**
 * Использование (из корня репозитория):
 *   pnpm bot:setup                 — применить настройки бота из .env
 *   pnpm bot:setup --dry-run       — показать запросы, ничего не отправляя
 *   pnpm bot:setup --webhook-url https://api.example.com/api/v1/telegram/webhook
 */
import { parseArgs } from 'node:util';
import { planCalls, redact, resolveConfig, runSetup } from './setup';

const { values } = parseArgs({
  options: {
    'dry-run': { type: 'boolean', default: false },
    'webhook-url': { type: 'string' },
    'menu-text': { type: 'string' },
  },
});

const { config, errors } = resolveConfig(process.env, {
  webhookUrl: values['webhook-url'],
  menuText: values['menu-text'],
});
if (!config) {
  for (const e of errors) console.error(`✗ ${e}`);
  process.exit(1);
}

if (values['dry-run']) {
  for (const call of planCalls(config)) console.log(JSON.stringify(redact(call), null, 2));
  process.exit(0);
}

try {
  const { info, problems } = await runSetup(config, fetch, console.log);
  console.log(
    JSON.stringify(
      {
        url: info.url,
        pending_update_count: info.pending_update_count,
        allowed_updates: info.allowed_updates,
        last_error_message: info.last_error_message ?? null,
      },
      null,
      2,
    ),
  );
  for (const p of problems) console.error(`! ${p}`);
  process.exit(problems.length > 0 ? 1 : 0);
} catch (error) {
  console.error(`✗ ${(error as Error).message}`);
  process.exit(1);
}
