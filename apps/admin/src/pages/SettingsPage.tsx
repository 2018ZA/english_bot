import type {
  PatchSettingsRequest,
  Settings,
  SettingsResponse,
} from '@english-bot/api-contract/client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError, api } from '../api/client';
import { useSettings } from '../api/queries';
import { Button, Card, Field, QueryState, inputClass, toast } from '../components/ui';
import { errorMessage } from '../i18n';

const XP_KEYS = [
  'new_word_correct',
  'review_correct',
  'grammar_correct',
  'lesson_bonus',
  'daily_cap',
  'min_answer_ms',
] as const;
const FSRS_KEYS = ['request_retention', 'fast_ms', 'slow_ms'] as const;

/** Только изменённые поля, вложенные объекты — частично (ADM-06). */
export function settingsDiff(initial: Settings, form: Settings): PatchSettingsRequest {
  const patch: PatchSettingsRequest = {};
  if (form.churn_threshold_days !== initial.churn_threshold_days)
    patch.churn_threshold_days = form.churn_threshold_days;
  if (form.report_timezone.trim() !== initial.report_timezone)
    patch.report_timezone = form.report_timezone.trim();
  const xp: Record<string, number> = {};
  for (const k of XP_KEYS) if (form.xp_rules[k] !== initial.xp_rules[k]) xp[k] = form.xp_rules[k];
  if (Object.keys(xp).length) patch.xp_rules = xp;
  const fsrs: Record<string, number> = {};
  for (const k of FSRS_KEYS) if (form.fsrs[k] !== initial.fsrs[k]) fsrs[k] = form.fsrs[k];
  if (Object.keys(fsrs).length) patch.fsrs = fsrs;
  if (form.features.reminders !== initial.features.reminders)
    patch.features = { reminders: form.features.reminders };
  return patch;
}

/** Первая ошибка валидации сервера: details = [{field, issue}] (формат BE-01). */
export function fieldIssue(error: unknown): { field: string; message: string } | null {
  if (!(error instanceof ApiError) || error.code !== 'VALIDATION_ERROR') return null;
  const details = Array.isArray(error.details)
    ? (error.details as { field?: string; issue?: string }[])
    : [];
  const first = details.find((d) => typeof d.field === 'string');
  return first?.field ? { field: first.field, message: first.issue ?? error.message } : null;
}

/** Числа формы заполнены (пустое поле — NaN, его не отправляем). */
export function settingsComplete(form: Settings): boolean {
  return [
    form.churn_threshold_days,
    ...Object.values(form.xp_rules),
    ...Object.values(form.fsrs),
  ].every(Number.isFinite);
}

export default function SettingsPage() {
  const settings = useSettings();
  return (
    <div className="space-y-4">
      <QueryState
        isPending={settings.isPending}
        error={settings.error}
        onRetry={() => void settings.refetch()}
      >
        {settings.data && (
          <SettingsForm key={JSON.stringify(settings.data)} initial={settings.data} />
        )}
      </QueryState>
    </div>
  );
}

function SettingsForm({ initial }: { initial: Settings }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [form, setForm] = useState<Settings>(initial);
  const [fieldError, setFieldError] = useState<{ field: string; message: string } | null>(null);
  const patch = settingsDiff(initial, form);
  const dirty = Object.keys(patch).length > 0;
  const complete = settingsComplete(form);

  const save = useMutation({
    mutationFn: () => api.patch<SettingsResponse>('/admin/settings', patch),
    onSuccess: (res) => {
      const { recompute, ...saved } = res;
      qc.setQueryData(['admin', 'settings'], saved);
      void qc.invalidateQueries({ queryKey: ['admin', 'audit'] });
      toast(recompute?.churn === 'queued' ? t('settings.recompute') : t('common.saved'));
    },
    onError: (error) => {
      const issue = fieldIssue(error);
      if (issue) setFieldError(issue);
      else toast(errorMessage(error));
    },
  });

  const errorFor = (field: string) => (fieldError?.field === field ? fieldError.message : null);
  const num = (value: string) => (value === '' ? Number.NaN : Number(value));

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        setFieldError(null);
        if (dirty && complete) save.mutate();
      }}
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t('nav.settings')}</h1>
        <Button
          type="submit"
          variant="primary"
          disabled={!dirty || !complete || save.isPending}
          testId="settings-save"
        >
          {dirty ? t('common.save') : t('settings.no_changes')}
        </Button>
      </header>
      <Card>
        <div className="grid gap-3 md:grid-cols-2">
          <Field
            label={t('settings.churn_threshold_days')}
            htmlFor="churn_threshold_days"
            error={errorFor('churn_threshold_days')}
          >
            <input
              id="churn_threshold_days"
              type="number"
              className={inputClass}
              value={Number.isNaN(form.churn_threshold_days) ? '' : form.churn_threshold_days}
              onChange={(e) => setForm({ ...form, churn_threshold_days: num(e.target.value) })}
            />
          </Field>
          <Field
            label={t('settings.report_timezone')}
            htmlFor="report_timezone"
            error={errorFor('report_timezone')}
          >
            <input
              id="report_timezone"
              className={inputClass}
              value={form.report_timezone}
              onChange={(e) => setForm({ ...form, report_timezone: e.target.value })}
            />
          </Field>
        </div>
      </Card>
      <Card title={t('settings.xp_rules')}>
        <div className="grid gap-3 md:grid-cols-3">
          {XP_KEYS.map((k) => (
            <Field
              key={k}
              label={t(`settings.${k}`)}
              htmlFor={`xp_rules.${k}`}
              error={errorFor(`xp_rules.${k}`)}
            >
              <input
                id={`xp_rules.${k}`}
                type="number"
                className={inputClass}
                value={Number.isNaN(form.xp_rules[k]) ? '' : form.xp_rules[k]}
                onChange={(e) =>
                  setForm({ ...form, xp_rules: { ...form.xp_rules, [k]: num(e.target.value) } })
                }
              />
            </Field>
          ))}
        </div>
      </Card>
      <Card title={t('settings.fsrs')}>
        <div className="grid gap-3 md:grid-cols-3">
          {FSRS_KEYS.map((k) => (
            <Field
              key={k}
              label={t(`settings.${k}`)}
              htmlFor={`fsrs.${k}`}
              error={errorFor(`fsrs.${k}`)}
            >
              <input
                id={`fsrs.${k}`}
                type="number"
                step={k === 'request_retention' ? 0.01 : 100}
                className={inputClass}
                value={Number.isNaN(form.fsrs[k]) ? '' : form.fsrs[k]}
                onChange={(e) =>
                  setForm({ ...form, fsrs: { ...form.fsrs, [k]: num(e.target.value) } })
                }
              />
            </Field>
          ))}
        </div>
      </Card>
      <Card title={t('settings.features')}>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={form.features.reminders}
            onChange={(e) => setForm({ ...form, features: { reminders: e.target.checked } })}
          />
          {t('settings.reminders')}
        </label>
      </Card>
    </form>
  );
}
