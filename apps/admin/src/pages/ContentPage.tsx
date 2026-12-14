import type { ImportResult } from '@english-bot/api-contract/client';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import { Button, Card, Field, TableScroll, cx, inputClass, toast } from '../components/ui';
import { errorMessage } from '../i18n';

const TYPES = ['topics', 'words', 'grammar', 'placement'] as const;
type ImportType = (typeof TYPES)[number];
export const MAX_IMPORT_BYTES = 20 * 1024 * 1024;

/** Отпечаток файла: «Применить» доступна только для того же файла, что прошёл проверку. */
export function fileKey(type: ImportType, file: File): string {
  return `${type}:${file.name}:${file.size}:${file.lastModified}`;
}

/** Импорт контента (ADM-05): «Проверить» (dry_run) → «Применить» тот же файл. */
export default function ContentPage() {
  const { t } = useTranslation();
  const [type, setType] = useState<ImportType>('words');
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [validatedKey, setValidatedKey] = useState<string | null>(null);

  const run = useMutation({
    mutationFn: ({ dryRun }: { dryRun: boolean }) => {
      const form = new FormData();
      form.set('type', type);
      form.set('dry_run', String(dryRun));
      form.set('file', file as File);
      return api.upload<ImportResult>('/admin/content/import', form);
    },
    onSuccess: (res) => {
      setResult(res);
      setValidatedKey(
        res.dry_run && res.status === 'validated' && file ? fileKey(type, file) : null,
      );
    },
    onError: (error) => toast(errorMessage(error)),
  });

  const tooLarge = file !== null && file.size > MAX_IMPORT_BYTES;
  const canApply = file !== null && validatedKey === fileKey(type, file) && !run.isPending;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">{t('content.title')}</h1>
      <Card>
        <div className="grid gap-3 md:grid-cols-2">
          <Field label={t('content.type')} htmlFor="import-type">
            <select
              id="import-type"
              className={inputClass}
              value={type}
              onChange={(e) => {
                setType(e.target.value as ImportType);
                setResult(null);
              }}
            >
              {TYPES.map((v) => (
                <option key={v} value={v}>
                  {t(`content_types.${v}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label={t('content.file')}
            htmlFor="import-file"
            error={tooLarge ? t('content.too_large') : null}
          >
            <input
              id="import-file"
              type="file"
              accept=".json,.csv,application/json,text/csv"
              data-testid="import-file"
              className="block w-full text-sm"
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                setResult(null);
              }}
            />
          </Field>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button
            onClick={() => run.mutate({ dryRun: true })}
            disabled={!file || tooLarge || run.isPending}
            testId="import-check"
          >
            {t('content.check')}
          </Button>
          <Button
            variant="primary"
            onClick={() => run.mutate({ dryRun: false })}
            disabled={!canApply}
            testId="import-apply"
          >
            {t('content.apply')}
          </Button>
          <span className="text-xs text-muted">{t('content.apply_hint')}</span>
        </div>
      </Card>
      {result && <ImportReport result={result} />}
    </div>
  );
}

function ImportReport({ result }: { result: ImportResult }) {
  const { t } = useTranslation();
  return (
    <Card title={t(`content.status_${result.status}`)}>
      <div data-testid="import-result" data-status={result.status} className="space-y-3">
        <div className="flex flex-wrap gap-4 text-sm">
          {(['created', 'updated', 'unchanged', 'errors'] as const).map((k) => (
            <p key={k}>
              <span className="text-muted">{t(`content.${k}`)}: </span>
              <span
                className={cx(
                  'font-semibold tabular-nums',
                  k === 'errors' && result.counts.errors > 0 && 'text-bad',
                )}
                data-testid={`count-${k}`}
              >
                {result.counts[k]}
              </span>
            </p>
          ))}
          {result.audio_jobs > 0 && (
            <p className="text-muted">{t('content.audio_jobs', { count: result.audio_jobs })}</p>
          )}
        </div>
        {result.errors.length > 0 && (
          <TableScroll>
            <table className="data" data-testid="import-errors">
              <thead>
                <tr>
                  <th>{t('content.row')}</th>
                  <th>{t('content.field')}</th>
                  <th>{t('content.code')}</th>
                  <th>{t('content.message')}</th>
                </tr>
              </thead>
              <tbody>
                {result.errors.map((e, i) => (
                  <tr key={i}>
                    <td>{e.row}</td>
                    <td className="font-mono text-xs">{e.field}</td>
                    <td className="font-mono text-xs">{e.code}</td>
                    <td className="whitespace-normal">{e.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        )}
      </div>
    </Card>
  );
}
