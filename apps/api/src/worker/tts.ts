import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import type { AppConfig } from '../config/config';
import type { TtsJob } from '../infra/queues';
import type { Metrics } from '../infra/metrics';

/** Синтез речи: возвращает mp3 (24 кГц, моно). */
export interface TtsProvider {
  synthesize(text: string, voice: string): Promise<Buffer>;
}

/** Хранилище медиа: кладёт файл и возвращает публичный URL через CDN. */
export interface MediaStorage {
  put(key: string, body: Buffer, contentType: string): Promise<string>;
}

export class GoogleTts implements TtsProvider {
  constructor(
    private readonly apiKey: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async synthesize(text: string, voice: string): Promise<Buffer> {
    const res = await this.fetchImpl('https://texttospeech.googleapis.com/v1/text:synthesize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': this.apiKey },
      body: JSON.stringify({
        input: { text },
        voice: { languageCode: voice.slice(0, 5), name: voice },
        audioConfig: { audioEncoding: 'MP3', sampleRateHertz: 24000 },
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`Google TTS ответил ${res.status}`);
    const body = (await res.json()) as { audioContent?: string };
    if (!body.audioContent) throw new Error('Google TTS вернул пустой ответ');
    return Buffer.from(body.audioContent, 'base64');
  }
}

export class S3Storage implements MediaStorage {
  private readonly client: S3Client;

  constructor(private readonly config: AppConfig) {
    this.client = new S3Client({
      region: config.S3_REGION,
      endpoint: config.S3_ENDPOINT || undefined,
      forcePathStyle: Boolean(config.S3_ENDPOINT),
      credentials: {
        accessKeyId: config.S3_ACCESS_KEY_ID ?? '',
        secretAccessKey: config.S3_SECRET_ACCESS_KEY ?? '',
      },
    });
  }

  async put(key: string, body: Buffer, contentType: string): Promise<string> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.config.S3_BUCKET_MEDIA,
        Key: key,
        Body: body,
        ContentType: contentType,
        CacheControl: 'public, max-age=31536000, immutable',
      }),
    );
    return `${(this.config.CDN_BASE_URL ?? '').replace(/\/$/, '')}/${key}`;
  }
}

/** Ключ файла по хешу текста и голоса (INF-03): одинаковый текст не синтезируется повторно. */
export function audioKey(text: string, voice: string): string {
  const hash = createHash('sha256').update(`${voice}\n${text}`).digest('hex').slice(0, 32);
  return `audio/${voice}/${hash}.mp3`;
}

export class TtsProcessor {
  constructor(
    private readonly pool: Pool,
    private readonly config: AppConfig,
    private readonly metrics: Metrics,
    private readonly provider: TtsProvider | null,
    private readonly storage: MediaStorage | null,
  ) {}

  /** Обработка одной задачи очереди tts. Ошибка пробрасывается — BullMQ повторит её (3 попытки). */
  async process(job: TtsJob): Promise<'done' | 'skipped'> {
    if (!this.provider || !this.storage) return 'skipped';
    const voice = job.kind === 'word' ? this.config.TTS_VOICE_WORD : this.config.TTS_VOICE_EXAMPLE;
    const table = job.kind === 'word' ? 'words' : 'word_examples';
    // Текст мог измениться после постановки задачи: озвучиваем актуальный.
    const { rows } = await this.pool.query<{ text: string; audio_url: string | null }>(
      `SELECT text_en AS text, audio_url FROM ${table} WHERE id = $1`,
      [job.id],
    );
    const row = rows[0];
    if (!row || row.audio_url) return 'skipped';
    const key = audioKey(row.text, voice);
    const audio = await this.provider.synthesize(row.text, voice);
    this.metrics.ttsCharacters.inc({ voice }, row.text.length);
    const url = await this.storage.put(key, audio, 'audio/mpeg');
    await this.pool.query(
      `UPDATE ${table} SET audio_url = $2, updated_at = now() WHERE id = $1 AND text_en = $3`,
      [job.id, url, row.text],
    );
    return 'done';
  }

  /** Учёт в отчёте импорта: успешная задача или окончательный сбой после всех попыток. */
  async settle(job: TtsJob, failure: string | null): Promise<void> {
    if (!job.importId) return;
    await this.pool.query(
      `UPDATE content_imports SET
         audio_pending = GREATEST(0, audio_pending - 1),
         audio_failed = CASE WHEN $2::text IS NULL THEN audio_failed
                             ELSE audio_failed || jsonb_build_array(jsonb_build_object('kind', $3::text, 'id', $4::bigint, 'error', $2::text)) END,
         audio_status = CASE WHEN audio_pending <= 1 THEN 'audio_done' ELSE audio_status END
       WHERE id = $1`,
      [job.importId, failure, job.kind, job.id],
    );
  }
}

export function createTtsProcessor(pool: Pool, config: AppConfig, metrics: Metrics): TtsProcessor {
  if (config.TTS_PROVIDER === 'google' && config.GOOGLE_TTS_API_KEY) {
    return new TtsProcessor(
      pool,
      config,
      metrics,
      new GoogleTts(config.GOOGLE_TTS_API_KEY),
      new S3Storage(config),
    );
  }
  return new TtsProcessor(pool, config, metrics, null, null);
}
