import {
  type DailyGoalMinutes,
  GOALS,
  type Goal,
  LEVELS,
  type Level,
  type User,
} from '@english-bot/api-contract/client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../api/client';
import { api } from '../api/instance';
import { invalidateProgress, keys, useMe } from '../api/queries';
import { Card, Chip, ErrorState, Page, SkeletonList, cx, useToast } from '../components/ui';
import { errorMessage } from '../i18n';
import {
  type SettingsForm,
  changedFields,
  deviceTimezone,
  filterZones,
  formFromUser,
  nicknameValid,
  timezones,
} from '../lib/settings';
import { useApp } from '../store/app';
import { MainAction } from '../telegram/buttons';
import { closeApp, cloudStorage, confirmDialog } from '../telegram/webapp';

const DAILY_GOALS: DailyGoalMinutes[] = [5, 10, 15];

/** Настройки (FE-11): форма из GET /me, в PATCH — только изменённые поля. */
export default function SettingsPage() {
  const me = useMe();
  return (
    <Page back bottomSpace>
      {me.isPending && <SkeletonList count={6} />}
      {me.isError && (
        <ErrorState message={errorMessage(me.error)} onRetry={() => void me.refetch()} />
      )}
      {me.data && <SettingsFormView key={me.data.id} user={me.data} />}
    </Page>
  );
}

function SettingsFormView({ user }: { user: User }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const toast = useToast((s) => s.show);
  const setUser = useApp((s) => s.setUser);
  const initial = useMemo(() => formFromUser(user), [user]);
  const [form, setForm] = useState<SettingsForm>(initial);
  const [nicknameError, setNicknameError] = useState<string | null>(null);
  const patch = changedFields(initial, form);
  const dirty = Object.keys(patch).length > 0;
  const nicknameOk = nicknameValid(form.nickname);

  const save = useMutation({
    mutationFn: () => api.patch<User>('/me', patch),
    onSuccess: (updated) => {
      qc.setQueryData(keys.me, updated);
      setUser(updated);
      invalidateProgress(qc);
      toast(t('common.saved'));
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code.startsWith('NICKNAME_'))
        setNicknameError(errorMessage(error));
      else toast(errorMessage(error));
    },
  });

  const set = <K extends keyof SettingsForm>(key: K, value: SettingsForm[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (dirty && nicknameOk) save.mutate();
      }}
    >
      <h1 className="text-title font-bold">{t('settings.title')}</h1>

      <Card>
        <label htmlFor="nickname" className="mb-1 block text-sm text-hint">
          {t('settings.nickname')}
        </label>
        <input
          id="nickname"
          data-testid="nickname"
          value={form.nickname}
          maxLength={20}
          autoComplete="off"
          aria-invalid={!nicknameOk || nicknameError !== null}
          aria-describedby="nickname-help"
          onChange={(e) => {
            set('nickname', e.target.value);
            setNicknameError(null);
          }}
          className={cx(
            'min-h-tap w-full rounded-btn bg-bg px-3 outline-none',
            (!nicknameOk || nicknameError) && 'ring-2 ring-error',
          )}
        />
        <p
          id="nickname-help"
          data-testid="nickname-error"
          className={cx('mt-1 text-sm', nicknameError || !nicknameOk ? 'text-error' : 'text-hint')}
        >
          {nicknameError ?? t('settings.nickname_hint')}
        </p>
      </Card>

      <Field label={t('settings.level')}>
        {LEVELS.map((l: Level) => (
          <Chip key={l} active={form.level === l} onClick={() => set('level', l)}>
            {l}
          </Chip>
        ))}
      </Field>

      <Field label={t('settings.goal')}>
        {GOALS.map((g: Goal) => (
          <Chip key={g} active={form.goal === g} onClick={() => set('goal', g)}>
            {t(`goals.${g}`)}
          </Chip>
        ))}
      </Field>

      <Field label={t('settings.daily_goal')}>
        {DAILY_GOALS.map((d) => (
          <Chip key={d} active={form.daily_goal_min === d} onClick={() => set('daily_goal_min', d)}>
            {t('common.minutes', { count: d })}
          </Chip>
        ))}
      </Field>

      <TimezonePicker value={form.timezone} onChange={(tz) => set('timezone', tz)} />

      <Card>
        <label className="flex min-h-tap items-center justify-between gap-3">
          <span>{t('settings.leaderboard_visible')}</span>
          <input
            type="checkbox"
            role="switch"
            data-testid="leaderboard-visible"
            checked={form.leaderboard_visible}
            onChange={(e) => set('leaderboard_visible', e.target.checked)}
            className="h-6 w-6 accent-[var(--tg-theme-button-color,#2481cc)]"
          />
        </label>
      </Card>

      {/* Напоминания скрыты флагом features.reminders до этапа 2 (S2-01). */}
      {user.features.reminders && (
        <Card>
          <label className="flex min-h-tap items-center justify-between gap-3">
            <span>{t('settings.reminders')}</span>
            <input
              type="checkbox"
              role="switch"
              data-testid="reminders-enabled"
              checked={form.reminders_enabled}
              onChange={(e) => set('reminders_enabled', e.target.checked)}
              className="h-6 w-6"
            />
          </label>
          <label className="flex min-h-tap items-center justify-between gap-3">
            <span>{t('settings.reminder_time')}</span>
            <input
              type="time"
              data-testid="reminder-time"
              value={form.reminder_time ?? ''}
              onChange={(e) => set('reminder_time', e.target.value || null)}
              className="min-h-tap rounded-btn bg-bg px-2"
            />
          </label>
        </Card>
      )}

      <DeleteAccount />

      <MainAction
        text={t('common.save')}
        disabled={!dirty || !nicknameOk}
        loading={save.isPending}
        onClick={() => save.mutate()}
      />
    </form>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Card>
      <p className="mb-2 text-sm text-hint">{label}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </Card>
  );
}

function TimezonePicker({ value, onChange }: { value: string; onChange: (tz: string) => void }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const all = useMemo(timezones, []);
  const device = deviceTimezone();
  const list = filterZones(all, query).slice(0, 50);
  return (
    <Card>
      <p className="mb-2 text-sm text-hint">
        {t('settings.timezone')}: <span className="text-text">{value}</span>
      </p>
      {device && device !== value && (
        <button
          type="button"
          onClick={() => onChange(device)}
          className="mb-2 min-h-tap text-link"
          data-testid="tz-device"
        >
          {t('settings.timezone_device', { tz: device })}
        </button>
      )}
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t('settings.timezone_search')}
        aria-label={t('settings.timezone_search')}
        className="min-h-tap w-full rounded-btn bg-bg px-3 outline-none"
      />
      {query.trim() && (
        <ul className="mt-2 max-h-56 overflow-y-auto" data-testid="tz-list">
          {list.map((tz) => (
            <li key={tz}>
              <button
                type="button"
                onClick={() => {
                  onChange(tz);
                  setQuery('');
                }}
                className={cx(
                  'min-h-tap w-full px-2 text-left',
                  tz === value && 'font-semibold text-link',
                )}
              >
                {tz}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Удаление аккаунта (FE-11): подтверждение → DELETE /me → очистка CloudStorage → закрытие. */
function DeleteAccount() {
  const { t } = useTranslation();
  const toast = useToast((s) => s.show);
  const remove = useMutation({
    mutationFn: () => api.delete<null>('/me', { confirm: true }),
    onSuccess: async () => {
      await cloudStorage.clear();
      closeApp();
    },
    onError: () => toast(t('settings.delete_failed')),
  });
  return (
    <button
      type="button"
      data-testid="delete-account"
      disabled={remove.isPending}
      onClick={() => {
        void confirmDialog(t('settings.delete_confirm')).then((ok) => {
          if (ok) remove.mutate();
        });
      }}
      className="min-h-tap w-full rounded-btn px-4 text-error"
    >
      {t('settings.delete')}
    </button>
  );
}
