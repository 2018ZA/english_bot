import type { ExportReport } from '@english-bot/api-contract/client';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, saveBlob } from '../api/client';
import { errorMessage } from '../i18n';
import { Button, toast } from './ui';

/** «Экспорт CSV» отчёта с теми же фильтрами, что на экране (AN-08). */
export function ExportButton({
  report,
  query,
  label,
}: {
  report: ExportReport;
  query: Record<string, string | number | boolean | undefined>;
  /** Подпись, если на экране несколько выгрузок: по умолчанию «Экспорт CSV». */
  label?: string;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const { blob, fileName } = await api.download(`/admin/export/${report}.csv`, query);
      saveBlob(blob, fileName ?? `${report}.csv`);
    } catch (error) {
      toast(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button onClick={() => void run()} disabled={busy} testId={`export-${report}`}>
      {busy ? t('common.exporting') : (label ?? t('common.export'))}
    </Button>
  );
}
