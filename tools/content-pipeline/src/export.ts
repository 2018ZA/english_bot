import { wordSchema, type WordItem } from '@english-bot/content-schema';
import type { WordDraft } from './types';

export interface ExportReport {
  exported: number;
  /** Ключи из вычитанного файла, которые заменили сгенерированные записи. */
  kept_from_base: number;
  skipped_flagged: number;
  invalid: { key: string; issues: string[] }[];
}

/**
 * Готовит файл импорта CNT-01 `words`: только записи без флагов и прошедшие схему.
 * Записи `base` (вычитанный методистом файл) имеют приоритет над сгенерированными
 * с тем же ключом — правки методиста не затираются повторной сборкой (CNT-05).
 */
export function exportWords(
  drafts: WordDraft[],
  base: WordItem[] = [],
): { file: { type: 'words'; items: WordItem[] }; report: ExportReport } {
  const report: ExportReport = { exported: 0, kept_from_base: 0, skipped_flagged: 0, invalid: [] };
  const baseKeys = new Set(base.map((w) => w.key));
  const items: WordItem[] = [...base];
  report.kept_from_base = drafts.filter((d) => baseKeys.has(d.key)).length;

  for (const draft of drafts) {
    if (baseKeys.has(draft.key)) continue;
    if (draft.flags.length > 0) {
      report.skipped_flagged++;
      continue;
    }
    const { flags: _flags, ...candidate } = draft;
    const parsed = wordSchema.safeParse(candidate);
    if (!parsed.success) {
      report.invalid.push({
        key: draft.key,
        issues: parsed.error.issues.map((i) => `${i.path.join('.') || '(запись)'}: ${i.message}`),
      });
      continue;
    }
    items.push(parsed.data);
  }
  report.exported = items.length;
  return { file: { type: 'words', items }, report };
}
