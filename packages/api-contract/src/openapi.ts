import { z } from 'zod';
import { API_PREFIX } from './constants';
import {
  activityQuerySchema,
  activityResponseSchema,
  adminLoginResponseSchema,
  auditLogEntrySchema,
  auditLogQuerySchema,
  createReferralLinkRequestSchema,
  distributionQuerySchema,
  distributionResponseSchema,
  flowQuerySchema,
  flowResponseSchema,
  importResultSchema,
  overviewResponseSchema,
  patchReferralLinkRequestSchema,
  patchSettingsRequestSchema,
  periodQuerySchema,
  referralLinkSchema,
  referralLinkStatsResponseSchema,
  referralLinksQuerySchema,
  retentionQuerySchema,
  retentionResponseSchema,
  settingsResponseSchema,
  settingsSchema,
  sourcesReportResponseSchema,
  telegramLoginRequestSchema,
} from './admin';
import { errorBodySchema, paginated } from './common';
import {
  cheatsheetQuerySchema,
  cheatsheetResponseSchema,
  grammarLessonResponseSchema,
  grammarSectionsResponseSchema,
  sourcesResponseSchema,
  topicDetailSchema,
  topicsQuerySchema,
  topicsResponseSchema,
} from './content';
import { clientEventsRequestSchema, clientEventsResponseSchema } from './events';
import {
  activeSessionResponseSchema,
  answerRequestSchema,
  answerResponseSchema,
  attemptSchema,
  finishResponseSchema,
  leaderboardQuerySchema,
  leaderboardResponseSchema,
  startSessionRequestSchema,
} from './learning';
import {
  authRequestSchema,
  authResponseSchema,
  deleteMeRequestSchema,
  homeResponseSchema,
  onboardingRequestSchema,
  onboardingResponseSchema,
  patchMeRequestSchema,
  placementTestResponseSchema,
  reviewDueResponseSchema,
  statsQuerySchema,
  statsResponseSchema,
  userSchema,
} from './user';

export type HttpMethod = 'get' | 'post' | 'patch' | 'delete';
export type RouteAuth = 'public' | 'tma' | 'user' | 'admin';

export interface RouteSpec {
  method: HttpMethod;
  /** Путь без префикса /api/v1, параметры в стиле OpenAPI: /topics/{id}. */
  path: string;
  summary: string;
  tag: string;
  auth: RouteAuth;
  query?: z.ZodType;
  body?: z.ZodType;
  /** multipart/form-data вместо JSON. */
  multipart?: Record<string, { type: string; format?: string; description: string }>;
  status?: number;
  response?: z.ZodType;
  /** Тип ответа, отличный от JSON (картинка, CSV). */
  mediaType?: string;
}

/** Реестр всех маршрутов MVP. Интеграционный тест сверяет его с маршрутами Nest. */
export const ROUTES: RouteSpec[] = [
  {
    method: 'get',
    path: '/health',
    summary: 'Проверка готовности',
    tag: 'system',
    auth: 'public',
    response: z.object({ status: z.string() }),
  },
  {
    method: 'post',
    path: '/auth',
    summary: 'Вход по initData (Authorization: tma <initData>)',
    tag: 'auth',
    auth: 'tma',
    body: authRequestSchema,
    status: 200,
    response: authResponseSchema,
  },
  { method: 'get', path: '/me', summary: 'Профиль', tag: 'me', auth: 'user', response: userSchema },
  {
    method: 'patch',
    path: '/me',
    summary: 'Изменение профиля и настроек',
    tag: 'me',
    auth: 'user',
    body: patchMeRequestSchema,
    response: userSchema,
  },
  {
    method: 'delete',
    path: '/me',
    summary: 'Удаление аккаунта',
    tag: 'me',
    auth: 'user',
    body: deleteMeRequestSchema,
    status: 204,
  },
  {
    method: 'get',
    path: '/me/stats',
    summary: 'Статистика пользователя',
    tag: 'me',
    auth: 'user',
    query: statsQuerySchema,
    response: statsResponseSchema,
  },
  {
    method: 'get',
    path: '/onboarding/placement-test',
    summary: 'Вопросы стартового теста',
    tag: 'onboarding',
    auth: 'user',
    response: placementTestResponseSchema,
  },
  {
    method: 'post',
    path: '/me/onboarding',
    summary: 'Завершение онбординга',
    tag: 'onboarding',
    auth: 'user',
    body: onboardingRequestSchema,
    status: 200,
    response: onboardingResponseSchema,
  },
  {
    method: 'get',
    path: '/home',
    summary: 'Главный экран и план на день',
    tag: 'learning',
    auth: 'user',
    response: homeResponseSchema,
  },
  {
    method: 'get',
    path: '/review/due',
    summary: 'Слова к повторению',
    tag: 'learning',
    auth: 'user',
    response: reviewDueResponseSchema,
  },
  {
    method: 'get',
    path: '/topics',
    summary: 'Каталог тем',
    tag: 'content',
    auth: 'user',
    query: topicsQuerySchema,
    response: topicsResponseSchema,
  },
  {
    method: 'get',
    path: '/topics/{id}',
    summary: 'Тема со словами',
    tag: 'content',
    auth: 'user',
    response: topicDetailSchema,
  },
  {
    method: 'get',
    path: '/content/sources',
    summary: 'Источники контента и лицензии',
    tag: 'content',
    auth: 'user',
    response: sourcesResponseSchema,
  },
  {
    method: 'get',
    path: '/grammar/sections',
    summary: 'Разделы грамматики с прогрессом',
    tag: 'content',
    auth: 'user',
    response: grammarSectionsResponseSchema,
  },
  {
    method: 'get',
    path: '/grammar/lessons/{id}',
    summary: 'Теория урока грамматики',
    tag: 'content',
    auth: 'user',
    response: grammarLessonResponseSchema,
  },
  {
    method: 'get',
    path: '/grammar/cheatsheet',
    summary: 'Шпаргалка раздела',
    tag: 'content',
    auth: 'user',
    query: cheatsheetQuerySchema,
    response: cheatsheetResponseSchema,
  },
  {
    method: 'post',
    path: '/sessions',
    summary: 'Начать урок',
    tag: 'learning',
    auth: 'user',
    body: startSessionRequestSchema,
    status: 201,
    response: attemptSchema,
  },
  {
    method: 'get',
    path: '/sessions/active',
    summary: 'Активный урок',
    tag: 'learning',
    auth: 'user',
    response: activeSessionResponseSchema,
  },
  {
    method: 'post',
    path: '/sessions/{id}/answers',
    summary: 'Ответ на задание (60/мин)',
    tag: 'learning',
    auth: 'user',
    body: answerRequestSchema,
    status: 200,
    response: answerResponseSchema,
  },
  {
    method: 'post',
    path: '/sessions/{id}/finish',
    summary: 'Завершить урок',
    tag: 'learning',
    auth: 'user',
    status: 200,
    response: finishResponseSchema,
  },
  {
    method: 'get',
    path: '/leaderboard',
    summary: 'Рейтинг',
    tag: 'leaderboard',
    auth: 'user',
    query: leaderboardQuerySchema,
    response: leaderboardResponseSchema,
  },
  {
    method: 'post',
    path: '/events',
    summary: 'Клиентские события (до 50 в пакете)',
    tag: 'events',
    auth: 'user',
    body: clientEventsRequestSchema,
    status: 202,
    response: clientEventsResponseSchema,
  },
  {
    method: 'post',
    path: '/telegram/webhook',
    summary: 'Webhook Telegram (X-Telegram-Bot-Api-Secret-Token)',
    tag: 'system',
    auth: 'public',
    status: 200,
  },
  {
    method: 'post',
    path: '/admin/auth/telegram-login',
    summary: 'Вход в админку через Telegram Login Widget',
    tag: 'admin',
    auth: 'public',
    body: telegramLoginRequestSchema,
    status: 200,
    response: adminLoginResponseSchema,
  },
  {
    method: 'get',
    path: '/admin/overview',
    summary: 'Дашборд',
    tag: 'admin-reports',
    auth: 'admin',
    query: periodQuerySchema,
    response: overviewResponseSchema,
  },
  {
    method: 'get',
    path: '/admin/activity',
    summary: 'Активность',
    tag: 'admin-reports',
    auth: 'admin',
    query: activityQuerySchema,
    response: activityResponseSchema,
  },
  {
    method: 'get',
    path: '/admin/activity/distribution',
    summary: 'Распределение по часам и дням',
    tag: 'admin-reports',
    auth: 'admin',
    query: distributionQuerySchema,
    response: distributionResponseSchema,
  },
  {
    method: 'get',
    path: '/admin/users/flow',
    summary: 'Движение аудитории',
    tag: 'admin-reports',
    auth: 'admin',
    query: flowQuerySchema,
    response: flowResponseSchema,
  },
  {
    method: 'get',
    path: '/admin/users/sources',
    summary: 'Источники пользователей',
    tag: 'admin-reports',
    auth: 'admin',
    query: periodQuerySchema,
    response: sourcesReportResponseSchema,
  },
  {
    method: 'get',
    path: '/admin/retention',
    summary: 'Когортное удержание',
    tag: 'admin-reports',
    auth: 'admin',
    query: retentionQuerySchema,
    response: retentionResponseSchema,
  },
  {
    method: 'get',
    path: '/admin/referral-links',
    summary: 'Реферальные ссылки',
    tag: 'admin-referrals',
    auth: 'admin',
    query: referralLinksQuerySchema,
    response: paginated(referralLinkSchema),
  },
  {
    method: 'post',
    path: '/admin/referral-links',
    summary: 'Создать ссылку',
    tag: 'admin-referrals',
    auth: 'admin',
    body: createReferralLinkRequestSchema,
    status: 201,
    response: referralLinkSchema,
  },
  {
    method: 'get',
    path: '/admin/referral-links/{id}',
    summary: 'Ссылка',
    tag: 'admin-referrals',
    auth: 'admin',
    response: referralLinkSchema,
  },
  {
    method: 'patch',
    path: '/admin/referral-links/{id}',
    summary: 'Изменить ссылку',
    tag: 'admin-referrals',
    auth: 'admin',
    body: patchReferralLinkRequestSchema,
    response: referralLinkSchema,
  },
  {
    method: 'get',
    path: '/admin/referral-links/{id}/qr.png',
    summary: 'QR-код ссылки',
    tag: 'admin-referrals',
    auth: 'admin',
    mediaType: 'image/png',
  },
  {
    method: 'get',
    path: '/admin/referral-links/{id}/stats',
    summary: 'Статистика ссылки',
    tag: 'admin-referrals',
    auth: 'admin',
    query: periodQuerySchema,
    response: referralLinkStatsResponseSchema,
  },
  {
    method: 'get',
    path: '/admin/settings',
    summary: 'Настройки',
    tag: 'admin-settings',
    auth: 'admin',
    response: settingsSchema,
  },
  {
    method: 'patch',
    path: '/admin/settings',
    summary: 'Изменить настройки',
    tag: 'admin-settings',
    auth: 'admin',
    body: patchSettingsRequestSchema,
    response: settingsResponseSchema,
  },
  {
    method: 'get',
    path: '/admin/audit-log',
    summary: 'Журнал действий',
    tag: 'admin-settings',
    auth: 'admin',
    query: auditLogQuerySchema,
    response: paginated(auditLogEntrySchema),
  },
  {
    method: 'post',
    path: '/admin/content/import',
    summary: 'Импорт контента (dry_run по умолчанию)',
    tag: 'admin-content',
    auth: 'admin',
    multipart: {
      file: { type: 'string', format: 'binary', description: 'JSON или CSV, до 20 МБ' },
      type: { type: 'string', description: 'topics | words | grammar | placement' },
      dry_run: { type: 'string', description: 'true (по умолчанию) | false' },
    },
    status: 200,
    response: importResultSchema,
  },
  {
    method: 'get',
    path: '/admin/export/{report}',
    summary: 'Экспорт отчёта в CSV (UTF-8 BOM, «;»): report = <отчёт>.csv, например overview.csv',
    tag: 'admin-reports',
    auth: 'admin',
    mediaType: 'text/csv',
  },
];

const toSchema = (schema: z.ZodType, io: 'input' | 'output') =>
  z.toJSONSchema(schema, { io, unrepresentable: 'any', target: 'openapi-3.0' }) as Record<
    string,
    unknown
  >;

function queryParameters(schema: z.ZodType) {
  const json = toSchema(schema, 'input') as {
    properties?: Record<string, unknown>;
    required?: string[];
  };
  return Object.entries(json.properties ?? {}).map(([name, s]) => ({
    name,
    in: 'query',
    required: json.required?.includes(name) ?? false,
    schema: s,
  }));
}

/** Документ OpenAPI 3.0, собранный из схем контракта (BE-01). */
export function buildOpenApi(version: string): Record<string, unknown> {
  const paths: Record<string, Record<string, unknown>> = {};
  const errorResponse = {
    description: 'Ошибка',
    content: { 'application/json': { schema: toSchema(errorBodySchema, 'output') } },
  };
  for (const r of ROUTES) {
    const params = [...r.path.matchAll(/\{(\w+)\}/g)].map((m) => ({
      name: m[1],
      in: 'path',
      required: true,
      schema: m[1] === 'id' ? { type: 'integer', minimum: 1 } : { type: 'string' },
    }));
    const status = String(r.status ?? 200);
    const op: Record<string, unknown> = {
      summary: r.summary,
      tags: [r.tag],
      parameters: [...params, ...(r.query ? queryParameters(r.query) : [])],
      responses: {
        [status]: r.response
          ? {
              description: 'OK',
              content: { 'application/json': { schema: toSchema(r.response, 'output') } },
            }
          : r.mediaType
            ? {
                description: 'OK',
                content: { [r.mediaType]: { schema: { type: 'string', format: 'binary' } } },
              }
            : { description: 'OK' },
        default: errorResponse,
      },
    };
    if (r.auth === 'user' || r.auth === 'admin') op.security = [{ bearer: [] }];
    if (r.auth === 'tma') op.security = [{ tma: [] }];
    if (r.body) {
      op.requestBody = {
        required: true,
        content: { 'application/json': { schema: toSchema(r.body, 'input') } },
      };
    } else if (r.multipart) {
      op.requestBody = {
        required: true,
        content: {
          'multipart/form-data': {
            schema: { type: 'object', required: ['file', 'type'], properties: r.multipart },
          },
        },
      };
    }
    const path = `${API_PREFIX}${r.path}`;
    paths[path] = { ...(paths[path] ?? {}), [r.method]: op };
  }
  return {
    openapi: '3.0.3',
    info: {
      title: 'English Bot API',
      version,
      description: 'REST API Telegram Mini App для изучения английского',
    },
    servers: [{ url: '/' }],
    components: {
      securitySchemes: {
        bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        tma: { type: 'apiKey', in: 'header', name: 'Authorization', description: 'tma <initData>' },
      },
    },
    paths,
  };
}
