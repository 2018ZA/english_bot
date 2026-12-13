import type { HomeResponse } from '@english-bot/api-contract/client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { api } from '../api/instance';
import { invalidateProgress, useHome } from '../api/queries';
import {
  Avatar,
  Card,
  ErrorState,
  Page,
  ProgressBar,
  ProgressRing,
  SkeletonList,
  useToast,
} from '../components/ui';
import { errorMessage } from '../i18n';
import { planStepToRequest, useLaunchLesson } from '../lib/lesson';
import { MainAction } from '../telegram/buttons';

export function HomePage() {
  const { t } = useTranslation();
  const home = useHome();
  return (
    <Page tabbed bottomSpace>
      {home.isPending ? (
        <SkeletonList count={5} />
      ) : home.isError ? (
        <ErrorState message={errorMessage(home.error)} onRetry={() => void home.refetch()} />
      ) : (
        <HomeContent data={home.data} />
      )}
      {home.isPending && <span className="sr-only">{t('common.loading')}</span>}
    </Page>
  );
}

function HomeContent({ data }: { data: HomeResponse }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { launch, pending } = useLaunchLesson();
  const qc = useQueryClient();
  const toast = useToast((s) => s.show);
  const levelUp = useMutation({
    mutationFn: (level: string) => api.patch('/me', { level }),
    onSuccess: () => invalidateProgress(qc),
    onError: (e) => toast(errorMessage(e)),
  });
  const firstStep = data.daily_plan[0];

  return (
    <div className="space-y-3">
      <header className="flex items-center gap-3">
        <Avatar seed={data.avatar_seed} size={44} />
        <h1 className="text-title font-bold">{t('home.greeting', { nickname: data.nickname })}</h1>
      </header>

      <Card className="flex items-center gap-4" testId="daily-goal">
        <ProgressRing value={data.daily_goal.minutes_done} max={data.daily_goal.minutes_target}>
          {data.daily_goal.met
            ? '✓'
            : `${data.daily_goal.minutes_done}/${data.daily_goal.minutes_target}`}
        </ProgressRing>
        <div className="space-y-1">
          <p className="font-semibold">
            {data.daily_goal.met
              ? t('home.goal_done')
              : t('home.goal_progress', {
                  done: data.daily_goal.minutes_done,
                  target: data.daily_goal.minutes_target,
                })}
          </p>
          <p data-testid="streak">
            🔥 {t('home.streak', { count: data.streak.current })}{' '}
            <span className="text-hint">
              · {t('home.streak_best', { count: data.streak.best })}
            </span>
          </p>
          {data.streak.at_risk && <p className="text-sm text-error">{t('home.streak_risk')}</p>}
        </div>
      </Card>

      {data.active_session && (
        <Card onClick={() => navigate('/lesson')} testId="continue-lesson">
          <p className="font-semibold">{t('home.continue_title')}</p>
          <p className="mb-2 text-sm text-hint">
            {t('home.continue_progress', {
              answered: data.active_session.answered,
              total: data.active_session.total,
            })}
          </p>
          <ProgressBar value={data.active_session.answered} max={data.active_session.total} />
        </Card>
      )}

      {data.review_due_count > 0 && (
        <Card onClick={() => launch({ kind: 'review' })} testId="review-due">
          <p className="font-semibold">{t('home.review_title')}</p>
          <p className="text-hint">{t('common.words_count', { count: data.review_due_count })}</p>
        </Card>
      )}

      {data.recommended_topic && (
        <Card
          onClick={() => navigate(`/topics/${data.recommended_topic?.id}`)}
          testId="recommended-topic"
        >
          <p className="text-sm text-hint">{t('home.recommended_title')}</p>
          <p className="font-semibold">{data.recommended_topic.title}</p>
          <ProgressBar className="mt-2" value={data.recommended_topic.progress_pct} max={100} />
        </Card>
      )}

      {data.next_grammar_lesson && (
        <Card onClick={() => navigate(`/grammar/lessons/${data.next_grammar_lesson?.id}`)}>
          <p className="text-sm text-hint">{t('home.grammar_title')}</p>
          <p className="font-semibold">{data.next_grammar_lesson.title}</p>
        </Card>
      )}

      {data.level_up_suggestion && data.next_level && (
        <Card>
          <p className="font-semibold">{t('home.level_up_title', { level: data.next_level })}</p>
          <p className="mb-2 text-sm text-hint">{t('home.level_up_text')}</p>
          <button
            type="button"
            disabled={levelUp.isPending}
            onClick={() => levelUp.mutate(data.next_level as string)}
            className="min-h-tap rounded-btn bg-button px-4 text-button-text"
          >
            {t('home.level_up_action', { level: data.next_level })}
          </button>
        </Card>
      )}

      {!firstStep && !data.active_session && (
        <p className="py-2 text-center text-hint">{t('home.plan_done')}</p>
      )}

      <MainAction
        text={
          data.active_session
            ? t('home.continue_title')
            : firstStep
              ? t('home.start_plan')
              : t('home.more_lesson')
        }
        loading={pending}
        onClick={() => {
          if (data.active_session) navigate('/lesson');
          else if (firstStep) launch(planStepToRequest(firstStep));
          else navigate('/learn');
        }}
      />
    </div>
  );
}
