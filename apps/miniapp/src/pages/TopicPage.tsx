import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { useTopic } from '../api/queries';
import {
  AudioButton,
  Card,
  ErrorState,
  Page,
  ProgressBar,
  SkeletonList,
  cx,
} from '../components/ui';
import { errorMessage } from '../i18n';
import { useLaunchLesson } from '../lib/lesson';
import { MainAction } from '../telegram/buttons';

const STATUS_CLASS = { new: 'text-hint', learning: 'text-brand', learned: 'text-success' } as const;

/** Сколько слов в уроке из каталога (FE-06). */
export const CATALOG_LESSON_WORDS = 10;

export default function TopicPage() {
  const { t } = useTranslation();
  const id = Number(useParams().id);
  const topic = useTopic(id);
  const { launch, pending } = useLaunchLesson();

  return (
    <Page back bottomSpace title={topic.data?.title}>
      {topic.isPending ? (
        <SkeletonList />
      ) : topic.isError ? (
        <ErrorState message={errorMessage(topic.error)} onRetry={() => void topic.refetch()} />
      ) : (
        <>
          <Card className="mb-4">
            <p className="mb-2">{topic.data.description}</p>
            <p className="mb-2 text-sm text-hint">
              {topic.data.level} · {t('common.words_count', { count: topic.data.words_total })} ·{' '}
              {t('learn.progress', { pct: topic.data.progress_pct })}
            </p>
            <ProgressBar value={topic.data.progress_pct} max={100} />
          </Card>
          <ul className="space-y-2">
            {topic.data.words.map((w) => (
              <li
                key={w.id}
                className="flex items-center gap-3 rounded-card bg-bg-secondary px-4 py-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-semibold" lang="en">
                    {w.text_en} <span className="font-normal text-hint">{w.ipa}</span>
                  </p>
                  <p className="text-sm">{w.translations_ru.join(', ')}</p>
                </div>
                <span className={cx('text-xs', STATUS_CLASS[w.status])}>
                  {t(`learn.word_${w.status}`)}
                </span>
                <AudioButton url={w.audio_url} />
              </li>
            ))}
          </ul>
          {topic.data.words_new > 0 ? (
            <MainAction
              text={t('learn.learn_n', {
                count: Math.min(CATALOG_LESSON_WORDS, topic.data.words_new),
              })}
              loading={pending}
              onClick={() =>
                launch({
                  kind: 'words',
                  topic_id: id,
                  count: Math.min(CATALOG_LESSON_WORDS, topic.data.words_new),
                })
              }
            />
          ) : (
            <MainAction
              text={t('learn.topic_done')}
              loading={pending}
              onClick={() => launch({ kind: 'review' })}
            />
          )}
        </>
      )}
    </Page>
  );
}
