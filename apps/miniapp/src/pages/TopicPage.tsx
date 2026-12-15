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

/** Слова темы по уровням в порядке темы (тема охватывает несколько уровней, ADR-0011). */
export function groupByLevel<T extends { level: string }>(words: T[]): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const w of words) groups.set(w.level, [...(groups.get(w.level) ?? []), w]);
  return [...groups.entries()];
}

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
          {groupByLevel(topic.data.words).map(([level, words]) => (
            <section key={level} className="mb-4" data-testid={`level-${level}`}>
              <h2 className="mb-2 text-sm font-semibold text-hint">
                {level} · {t('common.words_count', { count: words.length })}
              </h2>
              <ul className="space-y-2">
                {words.map((w) => (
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
            </section>
          ))}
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
