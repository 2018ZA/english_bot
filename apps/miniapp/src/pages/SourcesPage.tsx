import { useTranslation } from 'react-i18next';
import { useSources } from '../api/queries';
import { Card, ErrorState, Page, SkeletonList } from '../components/ui';
import { errorMessage } from '../i18n';
import { openLink } from '../telegram/webapp';

/** «Об источниках» (FE-11, ТЗ 16.2): лицензии и цитирование открытых источников. */
export default function SourcesPage() {
  const { t } = useTranslation();
  const sources = useSources();
  return (
    <Page back title={t('sources.title')}>
      <p className="mb-4 text-hint">{t('sources.intro')}</p>
      {sources.isPending && <SkeletonList count={4} />}
      {sources.isError && (
        <ErrorState message={errorMessage(sources.error)} onRetry={() => void sources.refetch()} />
      )}
      <div className="space-y-2">
        {sources.data?.items.map((s) => (
          <Card key={s.name} testId="source">
            <h2 className="font-semibold">{s.name}</h2>
            <p className="text-sm">{s.what}</p>
            <p className="text-sm text-hint">{t('sources.license', { license: s.license })}</p>
            {s.citation && <p className="mt-1 text-xs text-hint">{s.citation}</p>}
            {s.url && (
              <button
                type="button"
                onClick={() => openLink(s.url as string)}
                className="mt-1 min-h-tap text-link"
              >
                {t('sources.open')}
              </button>
            )}
          </Card>
        ))}
      </div>
    </Page>
  );
}
