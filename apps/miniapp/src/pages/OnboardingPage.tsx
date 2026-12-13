import {
  type DailyGoalMinutes,
  type Goal,
  GOALS,
  type Level,
  type OnboardingRequest,
  type OnboardingResponse,
  type PlacementTestResponse,
} from '@english-bot/api-contract/client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { api, tracker } from '../api/instance';
import { fetchPlacementTest, invalidateProgress } from '../api/queries';
import { Card, ErrorState, Page, ProgressBar, SkeletonList, cx, useToast } from '../components/ui';
import { errorMessage } from '../i18n';
import { useApp } from '../store/app';
import { MainAction } from '../telegram/buttons';
import { hapticSelect } from '../telegram/webapp';

/** Уровни на выбор в онбординге: B2 открывается только повышением (методист). */
export const ONBOARDING_LEVELS: Level[] = ['A1', 'A2', 'B1'];
export const DAILY_GOALS: DailyGoalMinutes[] = [5, 10, 15];
export const DEFAULT_DAILY_GOAL: DailyGoalMinutes = 10;
/** Ответ «Не знаю» в тесте уровня: засчитывается как неверный. */
export const DONT_KNOW = '';

type Step = 'goal' | 'level' | 'daily' | 'test' | 'result';

type Placement = NonNullable<Extract<OnboardingRequest, { skipped: false }>['placement']>;

interface Draft {
  goal: Goal | null;
  level: Level | 'test' | null;
  daily: DailyGoalMinutes;
  placement: Placement | null;
}

/** Онбординг (FE-04): цель → уровень или тест → дневная цель → итог. «Пропустить» — на каждом шаге. */
export default function OnboardingPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const setUser = useApp((s) => s.setUser);
  const toast = useToast((s) => s.show);
  const [step, setStep] = useState<Step>('goal');
  const [draft, setDraft] = useState<Draft>({
    goal: null,
    level: null,
    daily: DEFAULT_DAILY_GOAL,
    placement: null,
  });
  const [result, setResult] = useState<OnboardingResponse | null>(null);

  useEffect(() => {
    if (step === 'level') tracker.screen('onboarding_level');
    else if (step === 'daily') tracker.screen('onboarding_daily_goal');
    else if (step === 'test') tracker.screen('onboarding_test');
  }, [step]);

  const submit = useMutation({
    mutationFn: (body: OnboardingRequest) => api.post<OnboardingResponse>('/me/onboarding', body),
    onSuccess: (response, body) => {
      setUser(response.user);
      invalidateProgress(qc);
      if (body.skipped) navigate('/', { replace: true });
      else {
        setResult(response);
        setStep('result');
      }
    },
    onError: (error) => toast(errorMessage(error)),
  });

  const finish = () => {
    if (!draft.goal) return;
    const placement = draft.level === 'test' ? draft.placement : null;
    submit.mutate({
      skipped: false,
      goal: draft.goal,
      daily_goal_min: draft.daily,
      ...(draft.level && draft.level !== 'test' ? { level: draft.level } : {}),
      ...(placement ? { placement } : {}),
    });
  };

  const skip = () => submit.mutate({ skipped: true });
  const stepIndex = { goal: 1, level: 2, test: 2, daily: 3, result: 3 }[step];
  const back =
    step === 'level' || step === 'test'
      ? () => setStep(step === 'test' ? 'level' : 'goal')
      : step === 'daily'
        ? () => setStep('level')
        : undefined;

  return (
    <Page bottomSpace back={back}>
      {step !== 'result' && (
        <div className="mb-4 flex items-center gap-3">
          {step === 'test' ? (
            <span className="flex-1" />
          ) : (
            <ProgressBar value={stepIndex} max={3} className="flex-1" />
          )}
          <span className="text-sm text-hint">
            {t('onboarding.step', { current: stepIndex, total: 3 })}
          </span>
          <button
            type="button"
            onClick={skip}
            className="min-h-tap px-2 text-link"
            data-testid="onboarding-skip"
          >
            {t('common.skip')}
          </button>
        </div>
      )}

      {step === 'goal' && (
        <Options
          title={t('onboarding.goal_title')}
          options={GOALS.map((g) => ({ value: g, label: t(`goals.${g}`) }))}
          value={draft.goal}
          onChange={(goal) => setDraft({ ...draft, goal })}
        />
      )}
      {step === 'goal' && (
        <MainAction
          text={t('common.continue')}
          disabled={!draft.goal}
          onClick={() => setStep('level')}
        />
      )}

      {step === 'level' && (
        <Options
          title={t('onboarding.level_title')}
          options={[
            ...ONBOARDING_LEVELS.map((l) => ({
              value: l as Level | 'test',
              label: t(`levels.${l}`),
            })),
            {
              value: 'test' as const,
              label: t('onboarding.level_test'),
              hint: t('onboarding.level_test_hint'),
            },
          ]}
          value={draft.level}
          onChange={(level) => setDraft({ ...draft, level })}
        />
      )}
      {step === 'level' && (
        <MainAction
          text={t('common.continue')}
          disabled={!draft.level}
          onClick={() => setStep(draft.level === 'test' ? 'test' : 'daily')}
        />
      )}

      {step === 'test' && (
        <PlacementTest
          onDone={(placement) => {
            setDraft({ ...draft, placement });
            setStep('daily');
          }}
        />
      )}

      {step === 'daily' && (
        <Options
          title={t('onboarding.daily_title')}
          options={DAILY_GOALS.map((d) => ({
            value: d,
            label: t('common.minutes', { count: d }),
            hint: d === DEFAULT_DAILY_GOAL ? t('onboarding.daily_default') : undefined,
          }))}
          value={draft.daily}
          onChange={(daily) => setDraft({ ...draft, daily })}
        />
      )}
      {step === 'daily' && (
        <MainAction text={t('common.continue')} loading={submit.isPending} onClick={finish} />
      )}

      {step === 'result' && result && (
        <section data-testid="onboarding-result" className="space-y-4 pt-6 text-center">
          <h1 className="text-title font-bold">
            {t('onboarding.result_title', { level: result.level })}
          </h1>
          {result.placement_result && (
            <p className="text-hint">
              {t('onboarding.result_score', {
                correct: result.placement_result.correct,
                total: result.placement_result.total,
              })}
            </p>
          )}
          {result.recommended_topic && (
            <p>{t('onboarding.result_topic', { title: result.recommended_topic.title })}</p>
          )}
          <MainAction
            text={t('onboarding.start')}
            onClick={() => navigate('/', { replace: true })}
          />
        </section>
      )}
    </Page>
  );
}

function Options<T extends string | number>({
  title,
  options,
  value,
  onChange,
}: {
  title: string;
  options: { value: T; label: string; hint?: string }[];
  value: T | null;
  onChange: (value: T) => void;
}) {
  return (
    <section className="space-y-3">
      <h1 className="text-title font-bold">{title}</h1>
      <div role="radiogroup" aria-label={title} className="grid gap-2">
        {options.map((o) => (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            data-testid={`option-${o.value}`}
            onClick={() => {
              hapticSelect();
              onChange(o.value);
            }}
            className={cx(
              'min-h-tap rounded-card px-4 py-3 text-left',
              value === o.value ? 'bg-button text-button-text' : 'bg-bg-secondary',
            )}
          >
            <span className="block font-semibold">{o.label}</span>
            {o.hint && <span className="block text-sm opacity-80">{o.hint}</span>}
          </button>
        ))}
      </div>
    </section>
  );
}

/** Тест уровня: вопросы с вариантами; ответы проверяет сервер при отправке онбординга (BE-06). */
function PlacementTest({ onDone }: { onDone: (placement: Placement) => void }) {
  const { t } = useTranslation();
  const [test, setTest] = useState<PlacementTestResponse | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [answers, setAnswers] = useState<{ question_id: number; answer: string }[]>([]);

  const load = () => {
    setError(null);
    fetchPlacementTest().then(setTest, setError);
  };
  useEffect(load, []);

  if (error) return <ErrorState message={errorMessage(error)} onRetry={load} />;
  if (!test) return <SkeletonList count={4} />;

  const index = answers.length;
  const question = test.questions[index];
  const answer = (value: string) => {
    if (!question) return;
    hapticSelect();
    const next = [...answers, { question_id: question.question_id, answer: value }];
    setAnswers(next);
    if (next.length === test.questions.length) onDone({ test_id: test.test_id, answers: next });
  };

  if (!question) return <SkeletonList count={2} />;
  return (
    <section data-testid="placement-question" className="space-y-4">
      <div className="flex items-center gap-3">
        <ProgressBar value={index} max={test.questions.length} className="flex-1" />
        <span className="text-sm text-hint">
          {t('onboarding.test_title', { current: index + 1, total: test.questions.length })}
        </span>
      </div>
      <Card>
        <p className="text-title font-semibold" lang="en">
          {question.prompt}
        </p>
      </Card>
      <div className="grid gap-2">
        {question.options.map((option) => (
          <button
            key={option}
            type="button"
            data-testid="option"
            onClick={() => answer(option)}
            className="min-h-tap rounded-btn bg-bg-secondary px-4 py-3 text-left"
            lang="en"
          >
            {option}
          </button>
        ))}
        <button
          type="button"
          onClick={() => answer(DONT_KNOW)}
          className="min-h-tap rounded-btn px-4 text-link"
        >
          {t('onboarding.test_dont_know')}
        </button>
      </div>
    </section>
  );
}
