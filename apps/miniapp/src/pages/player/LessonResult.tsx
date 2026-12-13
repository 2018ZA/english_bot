import type { FinishResponse } from '@english-bot/api-contract/client';
import { useTranslation } from 'react-i18next';
import { Card, ProgressRing, cx } from '../../components/ui';
import { MainAction } from '../../telegram/buttons';

/** Итоги урока: значения из ответа finish без пересчёта на клиенте (FE-08). */
export function LessonResult({
  result,
  onHome,
  onMore,
  onRetry,
  moreLabel,
}: {
  result: FinishResponse;
  onHome: () => void;
  onMore: () => void;
  onRetry: () => void;
  moreLabel: string;
}) {
  const { t } = useTranslation();
  const grammarFailed =
    (result.kind === 'grammar' || result.kind === 'grammar_review') && !result.passed;
  return (
    <section data-testid="lesson-result" className="space-y-3">
      <h1 className="text-title font-bold">
        {grammarFailed ? t('result.failed_title') : t('result.title')}
      </h1>
      <div className="grid grid-cols-2 gap-3">
        <Card>
          <p className="text-sm text-hint">{t('result.accuracy')}</p>
          <p className="text-title font-bold" data-testid="result-accuracy">
            {Math.round(result.accuracy * 100)}%
          </p>
          <p className="text-sm text-hint">
            {result.correct} / {result.total}
          </p>
        </Card>
        <Card>
          <p className="text-sm text-hint">{t('result.xp')}</p>
          <p className="text-title font-bold text-brand" data-testid="result-xp">
            +{result.xp_earned}
          </p>
          {result.xp_capped && <p className="text-xs text-hint">{t('result.xp_capped')}</p>}
        </Card>
        <Card className={cx(result.streak.increased && 'animate-[pulse_1s_ease-in-out_2]')}>
          <p className="text-sm text-hint">{t('result.streak')}</p>
          <p className="text-title font-bold">🔥 {result.streak.current}</p>
          {result.streak.increased && (
            <p className="text-xs text-success">{t('result.streak_up')}</p>
          )}
        </Card>
        <Card className="flex items-center gap-3">
          <ProgressRing
            value={result.daily_goal.minutes_done}
            max={result.daily_goal.minutes_target}
            size={56}
          >
            {result.daily_goal.met ? '✓' : result.daily_goal.minutes_done}
          </ProgressRing>
          <p className="text-sm">
            {result.daily_goal.met ? t('result.goal_met') : t('result.daily_goal')}
          </p>
        </Card>
      </div>
      {result.words_introduced.length > 0 && (
        <Card>
          <p className="mb-1 text-sm text-hint">{t('result.new_words')}</p>
          <p lang="en">{result.words_introduced.map((w) => w.text_en).join(', ')}</p>
        </Card>
      )}
      {result.words_learned.length > 0 && (
        <Card>
          <p className="mb-1 text-sm text-hint">{t('result.learned_words')}</p>
          <p lang="en">{result.words_learned.map((w) => w.text_en).join(', ')}</p>
        </Card>
      )}
      <button
        type="button"
        onClick={onHome}
        data-testid="result-home"
        className="min-h-tap w-full rounded-btn bg-bg-secondary px-4"
      >
        {t('result.to_home')}
      </button>
      {grammarFailed ? (
        <MainAction text={t('result.retry')} onClick={onRetry} />
      ) : (
        <MainAction text={moreLabel} onClick={onMore} />
      )}
    </section>
  );
}
