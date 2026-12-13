import {
  NICKNAME_MAX,
  NICKNAME_MIN,
  NICKNAME_PATTERN,
  type PatchMeRequest,
  type User,
} from '@english-bot/api-contract/client';

/** Поля формы настроек (FE-11). */
export type SettingsForm = Required<
  Pick<PatchMeRequest, 'nickname' | 'level' | 'daily_goal_min' | 'timezone' | 'leaderboard_visible'>
> & {
  goal: PatchMeRequest['goal'] | null;
  reminders_enabled: boolean;
  reminder_time: string | null;
};

export function formFromUser(user: User): SettingsForm {
  return {
    nickname: user.nickname,
    level: user.level,
    goal: user.goal,
    daily_goal_min: user.daily_goal_min,
    timezone: user.timezone,
    leaderboard_visible: user.leaderboard_visible,
    reminders_enabled: user.reminders_enabled,
    reminder_time: user.reminder_time,
  };
}

/** В PATCH /me уходят только изменённые поля (критерий приёмки FE-11). */
export function changedFields(initial: SettingsForm, form: SettingsForm): PatchMeRequest {
  const patch: PatchMeRequest = {};
  const nickname = form.nickname.trim();
  if (nickname !== initial.nickname) patch.nickname = nickname;
  if (form.level !== initial.level) patch.level = form.level;
  if (form.goal !== initial.goal && form.goal) patch.goal = form.goal;
  if (form.daily_goal_min !== initial.daily_goal_min) patch.daily_goal_min = form.daily_goal_min;
  if (form.timezone !== initial.timezone) patch.timezone = form.timezone;
  if (form.leaderboard_visible !== initial.leaderboard_visible)
    patch.leaderboard_visible = form.leaderboard_visible;
  if (form.reminders_enabled !== initial.reminders_enabled)
    patch.reminders_enabled = form.reminders_enabled;
  if (form.reminder_time !== initial.reminder_time && form.reminder_time)
    patch.reminder_time = form.reminder_time;
  return patch;
}

/** Клиентская проверка псевдонима; окончательная (занятость, мат) — на сервере. */
export function nicknameValid(value: string): boolean {
  const v = value.trim();
  return v.length >= NICKNAME_MIN && v.length <= NICKNAME_MAX && NICKNAME_PATTERN.test(v);
}

const FALLBACK_ZONES = [
  'Europe/Kaliningrad',
  'Europe/Moscow',
  'Europe/Samara',
  'Asia/Yekaterinburg',
  'Asia/Omsk',
  'Asia/Novosibirsk',
  'Asia/Krasnoyarsk',
  'Asia/Irkutsk',
  'Asia/Yakutsk',
  'Asia/Vladivostok',
  'Asia/Magadan',
  'Asia/Kamchatka',
  'Europe/Minsk',
  'Europe/Kiev',
  'Asia/Almaty',
  'Asia/Tashkent',
  'Asia/Tbilisi',
  'Asia/Yerevan',
  'Asia/Baku',
  'Europe/London',
  'Europe/Berlin',
  'America/New_York',
  'UTC',
];

/** Список IANA-поясов: из Intl, если браузер умеет, иначе — короткий список. */
export function timezones(): string[] {
  const intl = Intl as typeof Intl & { supportedValuesOf?: (key: 'timeZone') => string[] };
  try {
    const all = intl.supportedValuesOf?.('timeZone');
    if (all && all.length > 0) return all.includes('UTC') ? all : [...all, 'UTC'];
  } catch {
    // старый WebView
  }
  return FALLBACK_ZONES;
}

export function deviceTimezone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

/** Поиск пояса без учёта регистра; «/» и «_» сравниваются как пробел. */
export function filterZones(zones: string[], query: string): string[] {
  const norm = (s: string) => s.toLowerCase().replace(/[/_]/g, ' ');
  const q = norm(query.trim());
  return q ? zones.filter((z) => norm(z).includes(q)) : zones;
}
