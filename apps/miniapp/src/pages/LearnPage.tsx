import { LEVELS, type Level } from '@english-bot/api-contract/client';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';
import { useGrammar, useTopics } from '../api/queries';
import {
  Card,
  Chip,
  EmptyState,
  ErrorState,
  Page,
  ProgressBar,
  Segmented,
  SkeletonList,
  cx,
} from '../components/ui';
import { errorMessage } from '../i18n';
import { useLaunchLesson } from '../lib/lesson';
import { useApp } from '../store/app';

/** Значение, обновляющееся не чаще раза в `ms` (поиск тем, FE-06). */
export function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

export function LearnPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'grammar' ? 'grammar' : 'words';
  return (
    <Page tabbed>
      <Segmented
        value={tab}
        onChange={(v) => setParams(v === 'grammar' ? { tab: 'grammar' } : {}, { replace: true })}
        options={[
          { value: 'words', label: t('learn.words') },
          { value: 'grammar', label: t('learn.grammar') },
        ]}
      />
      {tab === 'words' ? <TopicsCatalog /> : <GrammarSections />}
    </Page>
  );
}

function TopicsCatalog() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const userLevel = useApp((s) => s.user?.level);
  const [level, setLevel] = useState<Level | undefined>(userLevel);
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim(), 300);
  const topics = useTopics(level, q);

  return (
    <div className="space-y-3">
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        <Chip active={level === undefined} onClick={() => setLevel(undefined)}>
          {t('learn.all_levels')}
        </Chip>
        {LEVELS.map((l) => (
          <Chip key={l} active={level === l} onClick={() => setLevel(l)}>
            {l}
          </Chip>
        ))}
      </div>
      <input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={t('learn.search')}
        aria-label={t('learn.search')}
        maxLength={60}
        className="min-h-tap w-full rounded-btn bg-bg-secondary px-4 text-base outline-none"
      />
      {topics.isPending ? (
        <SkeletonList />
      ) : topics.isError ? (
        <ErrorState message={errorMessage(topics.error)} onRetry={() => void topics.refetch()} />
      ) : topics.data.items.length === 0 ? (
        <EmptyState text={t('empty.search')} />
      ) : (
        topics.data.items.map((topic) => (
          <Card
            key={topic.id}
            onClick={() => navigate(`/topics/${topic.id}`)}
            testId={`topic-${topic.slug}`}
          >
            <div className="flex items-center gap-3">
              <span aria-hidden className="text-3xl">
                {topic.icon}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{topic.title}</p>
                <p className="text-sm text-hint">
                  {topic.level} · {t('common.words_count', { count: topic.words_total })} ·{' '}
                  {t('learn.progress', { pct: topic.progress_pct })}
                </p>
                <ProgressBar className="mt-2" value={topic.progress_pct} max={100} />
              </div>
            </div>
          </Card>
        ))
      )}
    </div>
  );
}

function GrammarSections() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const grammar = useGrammar();
  const { launch, pending } = useLaunchLesson();

  // Разделов 15, уроков 200: раскрыт раздел с первым непройденным уроком, остальные — по нажатию.
  const firstOpen = useMemo(
    () =>
      grammar.data?.sections.find((s) => s.lessons_passed < s.lessons_total)?.id ??
      grammar.data?.sections[0]?.id,
    [grammar.data],
  );
  const [toggled, setToggled] = useState<Record<number, boolean>>({});
  const isOpen = (id: number) => toggled[id] ?? id === firstOpen;

  if (grammar.isPending) return <SkeletonList />;
  if (grammar.isError)
    return (
      <ErrorState message={errorMessage(grammar.error)} onRetry={() => void grammar.refetch()} />
    );
  return (
    <div className="space-y-4">
      {grammar.data.sections.map((section) => (
        <section key={section.id} data-testid={`section-${section.type}`}>
          <div className="mb-2 flex items-center justify-between gap-2">
            <button
              type="button"
              aria-expanded={isOpen(section.id)}
              onClick={() => setToggled((m) => ({ ...m, [section.id]: !isOpen(section.id) }))}
              className="min-h-tap min-w-0 flex-1 text-left"
            >
              <h2 className="text-lg font-bold">
                <span aria-hidden className="mr-1 inline-block w-4 text-hint">
                  {isOpen(section.id) ? '▾' : '▸'}
                </span>
                {section.title}
              </h2>
              <p className="pl-5 text-sm text-hint">
                {t('learn.lessons_passed', {
                  passed: section.lessons_passed,
                  total: section.lessons_total,
                })}
              </p>
            </button>
            <button
              type="button"
              onClick={() => navigate(`/grammar/cheatsheet/${section.type}`)}
              className="min-h-tap rounded-btn bg-bg-secondary px-3 text-link"
            >
              {t('learn.cheatsheet')}
            </button>
          </div>
          {isOpen(section.id) && section.grammar_review_available && (
            <button
              type="button"
              disabled={pending}
              onClick={() => launch({ kind: 'grammar_review', section_id: section.id })}
              className="mb-2 min-h-tap w-full rounded-btn bg-brand px-4 font-semibold text-white"
            >
              {t('learn.mixed_practice')}
            </button>
          )}
          {isOpen(section.id) && (
            <ul className="space-y-2">
              {section.lessons.map((lesson) => (
                <li key={lesson.id}>
                  <Card
                    onClick={() => navigate(`/grammar/lessons/${lesson.id}`)}
                    testId={`lesson-${lesson.slug}`}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        aria-hidden
                        className={cx(
                          'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm',
                          lesson.status === 'passed'
                            ? 'bg-success text-white'
                            : lesson.status === 'failed'
                              ? 'bg-error text-white'
                              : 'bg-bg',
                        )}
                      >
                        {lesson.status === 'passed' ? '✓' : lesson.status === 'failed' ? '!' : ''}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">{lesson.title}</p>
                        <p className="text-sm text-hint">
                          {lesson.level}
                          {lesson.is_comparison && ` · ${t('learn.comparison')}`}
                          {lesson.status === 'failed' && ` · ${t('learn.status_failed')}`}
                          {lesson.status === 'passed' && ` · ${t('learn.status_passed')}`}
                          {lesson.best_accuracy !== null &&
                            ` · ${t('learn.best', { pct: Math.round(lesson.best_accuracy * 100) })}`}
                        </p>
                      </div>
                    </div>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}
