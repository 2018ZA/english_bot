import type { LeaderboardPeriod, LeaderboardResponse } from '@english-bot/api-contract/client';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useLeaderboard } from '../api/queries';
import {
  Avatar,
  EmptyState,
  ErrorState,
  Page,
  Segmented,
  SkeletonList,
  cx,
} from '../components/ui';
import { errorMessage } from '../i18n';

const PERIODS: LeaderboardPeriod[] = ['week', 'month', 'all'];

/** Рейтинг (FE-09): топ-100 и закреплённая строка «Я», если своя строка не видна. */
export default function LeaderboardPage() {
  const { t } = useTranslation();
  const [period, setPeriod] = useState<LeaderboardPeriod>('week');
  const query = useLeaderboard(period);
  return (
    <Page tabbed>
      <Segmented
        value={period}
        onChange={setPeriod}
        options={PERIODS.map((p) => ({ value: p, label: t(`leaderboard.${p}`) }))}
      />
      <div className="mt-4">
        {query.isPending && <SkeletonList count={8} />}
        {query.isError && (
          <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
        )}
        {query.data && <Board data={query.data} />}
      </div>
    </Page>
  );
}

function Board({ data }: { data: LeaderboardResponse }) {
  const { t } = useTranslation();
  const meRow = useRef<HTMLLIElement | null>(null);
  const [meVisible, setMeVisible] = useState(false);
  const meInTop = data.items.some((i) => i.is_me);

  useEffect(() => {
    const el = meRow.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setMeVisible(false);
      return;
    }
    const observer = new IntersectionObserver(([entry]) =>
      setMeVisible(entry?.isIntersecting ?? false),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [data]);

  const time = new Date(data.updated_at).toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <>
      {data.items.length === 0 ? (
        <EmptyState text={t('empty.leaderboard')} />
      ) : (
        <ol className="space-y-1" data-testid="leaderboard">
          {data.items.map((row) => (
            <li
              key={`${row.rank}-${row.nickname}`}
              ref={row.is_me ? meRow : undefined}
              data-testid={row.is_me ? 'leaderboard-me' : 'leaderboard-row'}
              className={cx(
                'flex min-h-tap items-center gap-3 rounded-btn px-3 py-2',
                row.is_me ? 'bg-button/15 font-semibold' : '',
              )}
            >
              <span className="w-8 text-right text-hint">{row.rank}</span>
              <Avatar seed={row.avatar_seed} size={32} />
              <span className="flex-1 truncate">
                {row.is_me ? `${row.nickname} · ${t('leaderboard.me')}` : row.nickname}
              </span>
              <span className="tabular-nums">{t('common.xp', { count: row.xp })}</span>
            </li>
          ))}
        </ol>
      )}
      <p className="mt-3 text-center text-xs text-hint">{t('leaderboard.updated', { time })}</p>
      {!(meInTop && meVisible) && (
        <>
          <div className="h-14" aria-hidden />
          <PinnedMe me={data.me} />
        </>
      )}
    </>
  );
}

function PinnedMe({ me }: { me: LeaderboardResponse['me'] }) {
  const { t } = useTranslation();
  return (
    <div
      data-testid="leaderboard-pinned"
      className="fixed inset-x-0 bottom-[calc(var(--safe-bottom,0px)+57px)] z-10 border-t border-bg-secondary bg-bg px-4 py-2"
    >
      <div className="mx-auto flex max-w-xl items-center gap-3">
        {me.hidden ? (
          <p className="flex-1 text-sm">
            {t('leaderboard.hidden')}{' '}
            <Link to="/settings" className="text-link">
              {t('leaderboard.hidden_link')}
            </Link>
          </p>
        ) : me.rank === null ? (
          <p className="flex-1 text-sm text-hint">{t('leaderboard.no_rank')}</p>
        ) : (
          <>
            <span className="w-8 text-right font-semibold">{me.rank}</span>
            <span className="flex-1 font-semibold">{t('leaderboard.me')}</span>
            <span className="tabular-nums">{t('common.xp', { count: me.xp })}</span>
          </>
        )}
      </div>
    </div>
  );
}
