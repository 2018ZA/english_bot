import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useParams } from 'react-router';
import { useGrammarLesson } from '../api/queries';
import Markdown from '../components/Markdown';
import { ErrorState, Page, SkeletonList } from '../components/ui';
import { errorMessage } from '../i18n';
import { useLaunchLesson } from '../lib/lesson';
import { MainAction } from '../telegram/buttons';

/** Теория урока грамматики и запуск упражнений (FE-07). */
export default function GrammarLessonPage() {
  const { t } = useTranslation();
  const id = Number(useParams().id);
  const { hash } = useLocation();
  const lesson = useGrammarLesson(id);
  const { launch, pending } = useLaunchLesson();

  useEffect(() => {
    if (!lesson.data || !hash) return;
    document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView();
  }, [lesson.data, hash]);

  return (
    <Page back bottomSpace title={lesson.data?.title}>
      {lesson.isPending ? (
        <SkeletonList />
      ) : lesson.isError ? (
        <ErrorState message={errorMessage(lesson.error)} onRetry={() => void lesson.refetch()} />
      ) : (
        <>
          <p className="mb-2 text-sm text-hint">
            {lesson.data.level} ·{' '}
            {t('learn.exercises_count', { count: lesson.data.exercises_count })}
            {lesson.data.is_comparison && ` · ${t('learn.comparison')}`}
          </p>
          <Markdown source={lesson.data.theory_md} />
          <MainAction
            text={t('learn.to_exercises')}
            loading={pending}
            onClick={() => launch({ kind: 'grammar', lesson_id: id })}
          />
        </>
      )}
    </Page>
  );
}
