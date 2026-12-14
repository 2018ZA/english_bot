import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { type NestExpressApplication } from '@nestjs/platform-express';
import { API_PREFIX } from '@english-bot/api-contract';
import * as Sentry from '@sentry/node';
import express, { type NextFunction, type Request, type Response } from 'express';
import { randomUUID } from 'node:crypto';
import pinoHttp from 'pino-http';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/http-exception.filter';
import { APP_CONFIG, type AppConfig, ConfigError, loadConfig } from './config/config';
import { LOGGER, type Logger } from './infra/logger';
import { Metrics, startMetricsServer } from './infra/metrics';
import { requestContext } from './infra/request-context';
import { installShutdown } from './infra/shutdown';

export { startMetricsServer };

/** Собирает приложение: общий код для main и интеграционных тестов. */
export async function createApp(): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
    logger: ['error', 'warn'],
  });
  configureApp(app);
  return app;
}

export function configureApp(app: NestExpressApplication): void {
  const config = app.get<AppConfig>(APP_CONFIG);
  const logger = app.get<Logger>(LOGGER);
  const metrics = app.get(Metrics);

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  // request_id → контекст запроса → логгер (BE-01). Входящий X-Request-Id принимается, если он короткий.
  app.use((req: Request, res: Response, next: NextFunction) => {
    const incoming = req.header('x-request-id');
    const requestId = incoming && /^[\w-]{8,64}$/.test(incoming) ? incoming : randomUUID();
    res.setHeader('X-Request-Id', requestId);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    requestContext.run({ requestId }, next);
  });
  app.use(
    pinoHttp({
      logger,
      genReqId: (_req, res) => res.getHeader('X-Request-Id') as string,
      // Логируем метод, путь без query (в query может быть initData) и статус — без IP и заголовков.
      serializers: {
        req: (req: { id: string; method: string; url: string }) => ({
          id: req.id,
          method: req.method,
          path: req.url.split('?')[0],
        }),
        res: (res: { statusCode: number }) => ({ status: res.statusCode }),
      },
      customProps: (req) => ({ user_id: (req as Request & { user?: { id: number } }).user?.id }),
      autoLogging: { ignore: (req) => req.url?.endsWith('/health') ?? false },
    }),
  );
  app.use((req: Request, res: Response, next: NextFunction) => {
    const end = metrics.httpDuration.startTimer();
    res.on('finish', () => {
      const route = (req.route?.path as string | undefined) ?? 'unmatched';
      end({ method: req.method, route, status: String(res.statusCode) });
      if (res.statusCode >= 500) metrics.httpErrors.inc({ route });
    });
    next();
  });
  app.use(express.json({ limit: '100kb' }));
  const filter = new AllExceptionsFilter(logger);
  // Ошибки body-parser (неверный JSON, большое тело) — в стандартном формате.
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const { status, body } = filter.toResponse(err);
    res.status(status).json(body);
  });

  app.enableCors({
    origin: config.CORS_ORIGINS.length > 0 ? config.CORS_ORIGINS : false,
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    allowedHeaders: ['Authorization', 'Content-Type', 'X-Request-Id'],
    maxAge: 600,
  });
  app.setGlobalPrefix(API_PREFIX.slice(1));
  app.useGlobalFilters(filter);
}

async function bootstrap(): Promise<void> {
  let config: AppConfig;
  try {
    config = loadConfig();
  } catch (error) {
    if (error instanceof ConfigError) {
      process.stderr.write(`${error.message}\n`);
      process.exit(1);
    }
    throw error;
  }
  if (config.SENTRY_DSN) {
    Sentry.init({
      dsn: config.SENTRY_DSN,
      environment: config.NODE_ENV,
      release: config.APP_VERSION,
      sendDefaultPii: false,
    });
  }
  const app = await createApp();
  const logger = app.get<Logger>(LOGGER);
  const metricsServer = startMetricsServer(app.get(Metrics), config.METRICS_PORT);
  // app.close() перестаёт принимать запросы, дожидается текущих и закрывает БД и Redis.
  installShutdown({
    logger,
    steps: [
      { name: 'http', run: () => app.close() },
      { name: 'metrics', run: () => new Promise((resolve) => metricsServer.close(resolve)) },
      { name: 'sentry', run: () => Sentry.close(2000) },
    ],
  });
  await app.listen(config.PORT, '0.0.0.0');
  logger.info({ port: config.PORT }, 'API запущен');
}

if (require.main === module) {
  void bootstrap();
}
