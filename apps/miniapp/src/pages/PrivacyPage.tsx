import { useQuery } from '@tanstack/react-query';
import { Suspense, lazy } from 'react';
import { useTranslation } from 'react-i18next';
import { ErrorState, Page, SkeletonList } from '../components/ui';
import { errorMessage } from '../i18n';

const Markdown = lazy(() => import('../components/Markdown'));

/** Путь статического файла политики: текст готовит заказчик с юристом и меняет без пересборки (FE-11). */
export const PRIVACY_URL = `${import.meta.env.BASE_URL}privacy.md`;

export default function PrivacyPage() {
  const { t } = useTranslation();
  const text = useQuery({
    queryKey: ['privacy'],
    queryFn: async () => {
      const res = await fetch(PRIVACY_URL, { cache: 'no-cache' });
      if (!res.ok) throw new Error(res.statusText);
      return res.text();
    },
    staleTime: Infinity,
  });
  return (
    <Page back title={t('privacy.title')}>
      {text.isPending && <SkeletonList count={6} />}
      {text.isError && (
        <ErrorState message={errorMessage(text.error)} onRetry={() => void text.refetch()} />
      )}
      {text.data && (
        <Suspense fallback={<SkeletonList count={6} />}>
          <article className="prose-theory">
            <Markdown source={text.data} />
          </article>
        </Suspense>
      )}
    </Page>
  );
}
