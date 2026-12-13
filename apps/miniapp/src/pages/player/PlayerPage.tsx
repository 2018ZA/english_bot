import type {
  ActiveSessionResponse,
  AnswerResponse,
  Attempt,
  FinishResponse,
  HomeResponse,
} from '@english-bot/api-contract/client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { ApiError } from '../../api/client';
import { api, tracker } from '../../api/instance';
import { invalidateProgress, keys } from '../../api/queries';
import {
  Card,
  ErrorState,
  Page,
  ProgressBar,
  SkeletonList,
  cx,
  preloadAudio,
  useToast,
} from '../../components/ui';
import { errorMessage } from '../../i18n';
import { planStepToRequest, useLaunchLesson } from '../../lib/lesson';
import { MainAction } from '../../telegram/buttons';
import {
  CLOUD_KEYS,
  cloudStorage,
  confirmDialog,
  haptic,
  setClosingConfirmation,
} from '../../telegram/webapp';
import { Exercise } from './exercises';
import { IntroCards } from './IntroCards';
import { LessonResult } from './LessonResult';
import {
  type PlayerState,
  advance,
  initialState,
  markIntroShown,
  pendingIntro,
  withRetry,
} from './state';

/** Ключ CloudStorage с локальным состоянием урока (показанные карточки), FE-08. */
const ACTIVE_ATTEMPT_KEY = CLOUD_KEYS.activeAttempt;

interface StoredAttempt {
  attempt_id: number;
  intro_blocks: number[];
  saved_at: string;
}

/** Повторяем только сетевые сбои и 5xx: ошибки валидации и 410 повторять бессмысленно. */
export function isTransient(error: unknown): boolean {
  return error instanceof ApiError && (error.code === 'network' || error.status >= 500);
}

export function parseStored(raw: string | null, attemptId: number): number[] {
  if (!raw) return [];
  try {
    const value = JSON.parse(raw) as Partial<StoredAttempt>;
    if (value.attempt_id !== attemptId || !Array.isArray(value.intro_blocks)) return [];
    return value.intro_blocks.filter((b): b is number => Number.isInteger(b));
  } catch {
    return [];
  }
}

/**
 * Плеер урока (FE-08). Источник истины — сервер: при входе попытка всегда перечитывается
 * из GET /sessions/active, поэтому урок продолжается после закрытия приложения.
 */
export default function PlayerPage() {
  const navigate = useNavigate();
  const query = useQuery({
    queryKey: keys.activeSession,
    queryFn: () => api.get<ActiveSessionResponse>('/sessions/active'),
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    staleTime: Infinity,
  });
  const [attempt, setAttempt] = useState<Attempt | null>(query.data?.attempt ?? null);
  const fresh = query.data?.attempt ?? null;

  useEffect(() => {
    // Новая попытка (например, «Дальше по плану» с экрана итогов) — пересоздаём плеер.
    if (fresh && fresh.attempt_id !== attempt?.attempt_id) setAttempt(fresh);
  }, [fresh, attempt?.attempt_id]);

  useEffect(() => {
    if (query.isSuccess && !query.isFetching && !fresh && !attempt)
      navigate('/', { replace: true });
  }, [query.isSuccess, query.isFetching, fresh, attempt, navigate]);

  if (attempt) return <Player key={attempt.attempt_id} attempt={attempt} />;
  if (query.isError) {
    return (
      <Page back>
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      </Page>
    );
  }
  return (
    <Page>
      <SkeletonList count={3} />
    </Page>
  );
}

type Phase = 'loading' | 'playing' | 'finishing' | 'finish_error' | 'result';

interface Answering {
  given: string | null;
  result: AnswerResponse | null;
  sending: boolean;
}

const IDLE: Answering = { given: null, result: null, sending: false };

function Player({ attempt }: { attempt: Attempt }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast((s) => s.show);
  const launcher = useLaunchLesson();
  const [state, setState] = useState<PlayerState>(() => initialState(attempt));
  const [phase, setPhase] = useState<Phase>('loading');
  const [answering, setAnswering] = useState<Answering>(IDLE);
  const [finish, setFinish] = useState<FinishResponse | null>(null);
  const [finishError, setFinishError] = useState<unknown>(null);
  const shownAt = useRef(Date.now());
  const item = state.queue[0];
  const intro = pendingIntro(state, attempt.intro_cards);

  const save = useCallback(
    (next: PlayerState) => {
      const stored: StoredAttempt = {
        attempt_id: attempt.attempt_id,
        intro_blocks: [...next.shownBlocks],
        saved_at: new Date().toISOString(),
      };
      void cloudStorage.set(ACTIVE_ATTEMPT_KEY, JSON.stringify(stored));
    },
    [attempt.attempt_id],
  );

  const leave = useCallback(
    (message?: string) => {
      setClosingConfirmation(false);
      void cloudStorage.remove(ACTIVE_ATTEMPT_KEY);
      qc.setQueryData<ActiveSessionResponse>(keys.activeSession, { attempt: null });
      void qc.invalidateQueries({ queryKey: keys.home });
      if (message) toast(message);
      navigate('/', { replace: true });
    },
    [navigate, qc, toast],
  );

  const handleFatal = useCallback(
    (error: unknown): boolean => {
      if (
        error instanceof ApiError &&
        (error.code === 'ATTEMPT_EXPIRED' || error.code === 'ATTEMPT_NOT_FOUND')
      ) {
        leave(t('player.expired'));
        return true;
      }
      return false;
    },
    [leave, t],
  );

  const runFinish = useCallback(async () => {
    setPhase('finishing');
    try {
      const response = await withRetry(
        () => api.post<FinishResponse>(`/sessions/${attempt.attempt_id}/finish`),
        isTransient,
      );
      setFinish(response);
      setPhase('result');
      tracker.screen('lesson_result');
      setClosingConfirmation(false);
      void cloudStorage.remove(ACTIVE_ATTEMPT_KEY);
      qc.setQueryData<ActiveSessionResponse>(keys.activeSession, { attempt: null });
      invalidateProgress(qc);
      if (response.streak.increased || response.daily_goal.met) haptic('success');
    } catch (error) {
      if (handleFatal(error)) return;
      setFinishError(error);
      setPhase('finish_error');
    }
  }, [attempt.attempt_id, handleFatal, qc]);

  // Восстановление: показанные карточки из CloudStorage; пустая очередь — сразу итоги.
  useEffect(() => {
    let cancelled = false;
    void cloudStorage.get(ACTIVE_ATTEMPT_KEY).then((raw) => {
      if (cancelled) return;
      const blocks = parseStored(raw, attempt.attempt_id);
      setState((s) => blocks.reduce(markIntroShown, s));
      setPhase('playing');
    });
    return () => {
      cancelled = true;
    };
  }, [attempt.attempt_id]);

  useEffect(() => {
    if (phase === 'playing' && !item) void runFinish();
  }, [phase, item, runFinish]);

  useEffect(() => {
    setClosingConfirmation(true);
    return () => setClosingConfirmation(false);
  }, []);

  // Время ответа считается с момента показа задания (не карточек знакомства).
  useEffect(() => {
    if (intro.length === 0) shownAt.current = Date.now();
  }, [item?.item_id, intro.length]);

  const submit = (answer: string) => {
    if (!item || answering.sending) return;
    setAnswering({ given: answer, result: null, sending: true });
    const body = {
      item_id: item.item_id,
      answer,
      time_ms: Math.min(3_600_000, Math.max(0, Date.now() - shownAt.current)),
    };
    withRetry(
      () => api.post<AnswerResponse>(`/sessions/${attempt.attempt_id}/answers`, body),
      isTransient,
    )
      .then((result) => {
        haptic(result.is_correct ? 'success' : 'error');
        setAnswering({ given: answer, result, sending: false });
        if (result.retry_item?.payload.audio_url) preloadAudio(result.retry_item.payload.audio_url);
      })
      .catch((error: unknown) => {
        setAnswering(IDLE);
        if (handleFatal(error)) return;
        toast(t('player.send_failed'), { label: t('common.retry'), run: () => submit(answer) });
      });
  };

  const next = () => {
    if (!answering.result) return;
    const nextState = advance(state, answering.result.retry_item, answering.result.progress);
    setState(nextState);
    setAnswering(IDLE);
    save(nextState);
    preloadAudio(nextState.queue[1]?.payload.audio_url);
  };

  const exit = async () => {
    if (phase === 'result' || (await confirmDialog(t('player.exit_confirm')))) {
      setClosingConfirmation(false);
      navigate('/');
    }
  };

  const nextByPlan = async () => {
    try {
      const home = await qc.fetchQuery({
        queryKey: keys.home,
        queryFn: () => api.get<HomeResponse>('/home'),
        staleTime: 0,
      });
      const step = home.daily_plan[0];
      if (step) launcher.launch(planStepToRequest(step));
      else navigate('/', { replace: true });
    } catch (error) {
      toast(errorMessage(error));
    }
  };

  const retryLesson = () => {
    if (attempt.lesson_id !== null && attempt.kind === 'grammar')
      launcher.launch({ kind: 'grammar', lesson_id: attempt.lesson_id });
    else if (attempt.section_id !== null)
      launcher.launch({ kind: 'grammar_review', section_id: attempt.section_id });
    else navigate('/', { replace: true });
  };

  if (phase === 'result' && finish) {
    return (
      <Page bottomSpace back={() => navigate('/', { replace: true })}>
        <LessonResult
          result={finish}
          moreLabel={t('result.next_plan')}
          onHome={() => navigate('/', { replace: true })}
          onMore={() => void nextByPlan()}
          onRetry={retryLesson}
        />
      </Page>
    );
  }

  return (
    <Page bottomSpace back={() => void exit()}>
      <div className="mb-4 flex items-center gap-3">
        <ProgressBar
          value={state.progress.answered}
          max={Math.max(1, state.progress.total)}
          className="flex-1"
        />
        <span className="text-sm text-hint" data-testid="player-progress">
          {t('player.progress', state.progress)}
        </span>
      </div>
      {phase === 'loading' && <SkeletonList count={3} />}
      {phase === 'finishing' && (
        <p className="py-10 text-center text-hint">{t('player.finishing')}</p>
      )}
      {phase === 'finish_error' && (
        <ErrorState message={errorMessage(finishError)} onRetry={() => void runFinish()} />
      )}
      {phase === 'playing' && item && intro.length > 0 && (
        <IntroCards
          key={item.block ?? 0}
          cards={intro}
          onDone={() => {
            const nextState = markIntroShown(state, item.block as number);
            setState(nextState);
            save(nextState);
          }}
        />
      )}
      {phase === 'playing' && item && intro.length === 0 && (
        <>
          <Exercise
            key={item.item_id}
            item={item}
            result={answering.result}
            given={answering.given}
            sending={answering.sending}
            onSubmit={submit}
          />
          {answering.result && <Feedback result={answering.result} />}
          {answering.result && <MainAction text={t('common.next')} onClick={next} />}
        </>
      )}
    </Page>
  );
}

function Feedback({ result }: { result: AnswerResponse }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const ok = result.is_correct;
  return (
    <Card testId="feedback" className={cx('mt-4', ok ? 'bg-success/15' : 'bg-error/15')}>
      <p className={cx('font-semibold', ok ? 'text-success' : 'text-error')} role="status">
        {ok && result.with_typo
          ? t('player.almost', { answer: result.correct_answer })
          : ok
            ? t('player.correct')
            : t('player.wrong')}
      </p>
      {!ok && (
        <p className="mt-1" lang="en">
          {t('player.right_answer', { answer: result.correct_answer })}
        </p>
      )}
      {result.explanation && <p className="mt-2 text-sm">{result.explanation}</p>}
      {result.rule_ref && (
        <button
          type="button"
          className="mt-2 min-h-tap text-link"
          onClick={() =>
            navigate(`/grammar/lessons/${result.rule_ref?.lesson_id}#${result.rule_ref?.anchor}`)
          }
        >
          {t('player.rule')} →
        </button>
      )}
    </Card>
  );
}
