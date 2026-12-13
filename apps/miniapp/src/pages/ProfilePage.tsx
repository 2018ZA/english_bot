import type { StatsResponse } from '@english-bot/api-contract/client';
import { Suspense, lazy, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { useStats } from '../api/queries';
import {
  Avatar,
  Card,
  ErrorState,
  Page,
  ProgressBar,
  Segmented,
  Skeleton,
  SkeletonList,
  cx,
} from '../components/ui';
import { errorMessage } from '../i18n';
import { calendarWeeks, formatAccuracy } from '../lib/stats';
import { useApp } from '../store/app';

const XpChart = lazy(() => import('../components/charts/XpChart'));

const HEAT_CLASSES = ['bg-bg-secondary', 'bg-success/30', 'bg-success/60', 'bg-success'] as const;

/** Профиль и статистика (FE-10). Значения выводятся из GET /me/stats без пересчёта. */
export default function ProfilePage() {
  const { t } = useTranslation();
  const user = useApp((s) => s.user);
  const [range, setRange] = useState<'7d' | '30d'>('7d');
  const stats = useStats(range);

  return (
    <Page tabbed>
      {user && (
        <header className="mb-4 flex items-center gap-3">
          <Avatar seed={user.avatar_seed} size={56} />
          <div>
            <h1 className="text-title font-bold" data-testid="profile-nickname">
              {user.nickname}
            </h1>
            <p className="text-hint">
              {t('profile.level', { level: stats.data?.level ?? user.level })}
            </p>
          </div>
        </header>
      )}
      {stats.isPending && <SkeletonList count={4} />}
      {stats.isError && (
        <ErrorState message={errorMessage(stats.error)} onRetry={() => void stats.refetch()} />
      )}
      {stats.data && <Stats data={stats.data} range={range} onRange={setRange} />}
      <Menu isAdmin={user?.role === 'admin'} />
    </Page>
  );
}

function Stats({
  data,
  range,
  onRange,
}: {
  data: StatsResponse;
  range: '7d' | '30d';
  onRange: (r: '7d' | '30d') => void;
}) {
  const { t } = useTranslation();
  const dash = t('common.dash');
  const tiles: [string, string, string][] = [
    ['xp', t('profile.xp_total'), String(data.xp_total)],
    ['streak', t('profile.streak'), t('profile.streak_value', data.streak)],
    ['words', t('profile.words_learned'), String(data.words_learned)],
    ['grammar', t('profile.grammar_passed'), String(data.grammar_lessons_passed)],
    [
      'rank',
      t('profile.rank_week'),
      data.leaderboard_rank.week === null ? dash : `#${data.leaderboard_rank.week}`,
    ],
    ['acc7', t('profile.accuracy_7'), formatAccuracy(data.accuracy.d7, dash)],
    ['acc30', t('profile.accuracy_30'), formatAccuracy(data.accuracy.d30, dash)],
  ];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        {tiles.map(([key, label, value]) => (
          <Card key={key} testId={`stat-${key}`}>
            <p className="text-xs text-hint">{label}</p>
            <p className="text-title font-bold tabular-nums">{value}</p>
          </Card>
        ))}
      </div>

      <Card>
        <h2 className="mb-2 font-semibold">{t('profile.xp_chart')}</h2>
        <Segmented
          value={range}
          onChange={onRange}
          options={[
            { value: '7d', label: t('profile.days_7') },
            { value: '30d', label: t('profile.days_30') },
          ]}
        />
        <Suspense fallback={<Skeleton className="h-36" />}>
          <XpChart data={data.xp_by_day} label={t('profile.xp_chart')} />
        </Suspense>
      </Card>

      <Card>
        <h2 className="mb-2 font-semibold">{t('profile.calendar')}</h2>
        <Heatmap days={data.activity_calendar} />
      </Card>

      {data.progress.topics.length > 0 && (
        <Card>
          <h2 className="mb-2 font-semibold">{t('profile.progress_topics')}</h2>
          <ProgressList
            items={data.progress.topics.map((p) => ({
              key: String(p.topic_id),
              label: p.title,
              pct: p.progress_pct,
            }))}
          />
        </Card>
      )}
      <Card>
        <h2 className="mb-2 font-semibold">{t('profile.progress_grammar')}</h2>
        <ProgressList
          items={data.progress.grammar.map((g) => ({
            key: g.section,
            label: `${t(`profile.section_${g.section}`)} · ${g.lessons_passed}/${g.lessons_total}`,
            pct: g.progress_pct,
          }))}
        />
      </Card>
    </div>
  );
}

/** Тепловая карта за 90 дней: 13 столбцов-недель, ячейки тянутся по ширине (читается на 320 px). */
function Heatmap({ days }: { days: { date: string; lessons: number }[] }) {
  const { t } = useTranslation();
  const weeks = calendarWeeks(days);
  return (
    <div>
      <div className="flex gap-[3px]" data-testid="heatmap">
        {weeks.map((week, w) => (
          <div key={w} className="flex flex-1 flex-col gap-[3px]">
            {Array.from({ length: 7 }, (_, d) => {
              const cell = week[d];
              return cell ? (
                <div
                  key={d}
                  title={`${cell.date}: ${cell.lessons}`}
                  data-bucket={cell.bucket}
                  className={cx('aspect-square rounded-[3px]', HEAT_CLASSES[cell.bucket])}
                />
              ) : (
                <div key={d} className="aspect-square" />
              );
            })}
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-end gap-1 text-xs text-hint">
        {t('profile.calendar_less')}
        {HEAT_CLASSES.map((c) => (
          <span key={c} className={cx('inline-block h-3 w-3 rounded-[3px]', c)} />
        ))}
        {t('profile.calendar_more')}
      </div>
    </div>
  );
}

function ProgressList({ items }: { items: { key: string; label: string; pct: number }[] }) {
  return (
    <ul className="space-y-2">
      {items.map((i) => (
        <li key={i.key}>
          <div className="mb-1 flex justify-between text-sm">
            <span className="truncate">{i.label}</span>
            <span className="text-hint">{i.pct}%</span>
          </div>
          <ProgressBar value={i.pct} max={100} />
        </li>
      ))}
    </ul>
  );
}

/** Админ-панель живёт по адресу /admin/ того же домена и входит по initData (ADM-01). */
export const ADMIN_PATH = '/admin/';

function Menu({ isAdmin }: { isAdmin: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const items = [
    { key: 'settings', label: t('profile.menu_settings'), run: () => navigate('/settings') },
    { key: 'sources', label: t('profile.menu_sources'), run: () => navigate('/sources') },
    { key: 'privacy', label: t('profile.menu_privacy'), run: () => navigate('/privacy') },
    ...(isAdmin
      ? [
          {
            key: 'admin',
            label: t('profile.menu_admin'),
            run: () => window.location.assign(ADMIN_PATH),
          },
        ]
      : []),
  ];
  return (
    <nav className="mt-4 overflow-hidden rounded-card bg-bg-secondary">
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          data-testid={`menu-${item.key}`}
          onClick={item.run}
          className="flex min-h-tap w-full items-center justify-between border-b border-bg px-4 py-3 text-left last:border-b-0"
        >
          {item.label}
          <span aria-hidden className="text-hint">
            ›
          </span>
        </button>
      ))}
    </nav>
  );
}
