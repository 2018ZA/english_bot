import { useParams } from 'react-router';
import { useCheatsheet } from '../api/queries';
import Markdown from '../components/Markdown';
import { ErrorState, Page, SkeletonList } from '../components/ui';
import { errorMessage } from '../i18n';

/** Шпаргалка раздела: сводная таблица прокручивается по горизонтали на 320 px (FE-07). */
export default function CheatsheetPage() {
  const section = useParams().section === 'modals' ? 'modals' : 'tenses';
  const sheet = useCheatsheet(section);
  return (
    <Page back title={sheet.data?.title}>
      {sheet.isPending ? (
        <SkeletonList />
      ) : sheet.isError ? (
        <ErrorState message={errorMessage(sheet.error)} onRetry={() => void sheet.refetch()} />
      ) : (
        <Markdown source={sheet.data.cheatsheet_md} />
      )}
    </Page>
  );
}
