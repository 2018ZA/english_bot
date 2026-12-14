import type { Granularity } from '@english-bot/api-contract/client';
import { useTranslation } from 'react-i18next';
import { type Filters, PRESETS, type Preset, hourAllowed, presetRange } from '../lib/period';
import { Segmented, inputClass } from './ui';

/** Фильтр периода и гранулярности (ADM-02): пресеты, свой диапазон, шаг. */
export function PeriodFilter({
  filters,
  today,
  onChange,
  granularities,
}: {
  filters: Filters;
  today: string;
  onChange: (f: Filters) => void;
  /** Доступные шаги; без списка выбор шага не показывается. */
  granularities?: Granularity[];
}) {
  const { t } = useTranslation();
  const setPreset = (preset: Preset | 'custom') => {
    if (preset === 'custom') return onChange({ ...filters, preset: 'custom' });
    const range = presetRange(preset, today);
    const granularity =
      filters.granularity === 'hour' && !hourAllowed(range.from, range.to)
        ? 'day'
        : filters.granularity;
    onChange({ ...range, preset, granularity });
  };
  const setRange = (from: string, to: string) => {
    if (!from || !to || from > to) return;
    const granularity =
      filters.granularity === 'hour' && !hourAllowed(from, to) ? 'day' : filters.granularity;
    onChange({ from, to, preset: 'custom', granularity });
  };
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="period-filter">
      <Segmented
        label={t('period.custom')}
        value={filters.preset}
        onChange={setPreset}
        options={[
          ...PRESETS.map((p) => ({ value: p as Preset | 'custom', label: t(`period.${p}`) })),
          { value: 'custom', label: t('period.custom') },
        ]}
      />
      {filters.preset === 'custom' && (
        <span className="flex items-center gap-1">
          <input
            type="date"
            aria-label={t('period.from')}
            className={`${inputClass} w-auto`}
            value={filters.from}
            max={filters.to}
            onChange={(e) => setRange(e.target.value, filters.to)}
          />
          <span aria-hidden>–</span>
          <input
            type="date"
            aria-label={t('period.to')}
            className={`${inputClass} w-auto`}
            value={filters.to}
            min={filters.from}
            max={today}
            onChange={(e) => setRange(filters.from, e.target.value)}
          />
        </span>
      )}
      {granularities && (
        <Segmented
          label={t('period.granularity')}
          value={filters.granularity}
          onChange={(granularity) => onChange({ ...filters, granularity })}
          options={granularities.map((g) => ({
            value: g,
            label: t(`granularity.${g}`),
            disabled: g === 'hour' && !hourAllowed(filters.from, filters.to),
            title:
              g === 'hour' && !hourAllowed(filters.from, filters.to)
                ? t('period.hour_disabled')
                : undefined,
          }))}
        />
      )}
    </div>
  );
}
