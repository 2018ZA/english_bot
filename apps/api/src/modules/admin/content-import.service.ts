import { Inject, Injectable } from '@nestjs/common';
import type { ImportResult } from '@english-bot/api-contract';
import { type ContentType, isContentType } from '@english-bot/content-schema';
import { AppError, Errors } from '../../common/app-error';
import { contentImports } from '../../db/schema';
import { DB, type Db } from '../../infra/database';
import { Queues } from '../../infra/queues';
import { LessonContent } from '../learning/lesson-content';
import { AuditService } from './audit.service';
import { ContentImporter } from './content-importer';

/** Лимит размера файла импорта (ADM-05). */
export const IMPORT_MAX_BYTES = 20 * 1024 * 1024;
/** Сколько ошибок отдаём в ответе (полный список хранится в content_imports). */
const ERRORS_IN_RESPONSE = 500;

export interface UploadedContentFile {
  originalname: string;
  size: number;
  buffer: Buffer;
}

@Injectable()
export class ContentImportService {
  private readonly importer: ContentImporter;

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly audit: AuditService,
    private readonly queues: Queues,
    private readonly lessonContent: LessonContent,
  ) {
    this.importer = new ContentImporter(db);
  }

  static parseType(value: unknown): ContentType {
    if (typeof value !== 'string' || !isContentType(value)) {
      throw Errors.validation(
        [{ field: 'type', issue: 'Ожидается topics, words, grammar или placement' }],
        400,
      );
    }
    return value;
  }

  static parseDryRun(value: unknown): boolean {
    if (value === undefined || value === '' || value === 'true') return true;
    if (value === 'false') return false;
    throw Errors.validation([{ field: 'dry_run', issue: 'Ожидается true или false' }], 400);
  }

  async import(
    adminId: number,
    type: ContentType,
    file: UploadedContentFile | undefined,
    dryRun: boolean,
  ): Promise<ImportResult> {
    if (!file) throw Errors.validation([{ field: 'file', issue: 'Файл не передан' }], 400);
    if (file.size > IMPORT_MAX_BYTES) throw new AppError('FILE_TOO_LARGE', 'Файл больше 20 МБ');
    const name = file.originalname.slice(0, 255);
    if (!/\.(json|csv)$/i.test(name)) {
      throw Errors.validation([{ field: 'file', issue: 'Поддерживаются файлы .json и .csv' }], 422);
    }
    let text: string;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(file.buffer);
    } catch {
      throw Errors.validation(
        [{ field: 'file', issue: 'Файл должен быть в кодировке UTF-8' }],
        422,
      );
    }

    const outcome = await this.importer.run(type, name, text, dryRun);
    const audioJobs = outcome.status === 'applied' ? outcome.needAudio : [];

    const [row] = await this.db
      .insert(contentImports)
      .values({
        adminUserId: adminId,
        type,
        fileName: name,
        dryRun,
        status: outcome.status,
        counts: outcome.counts,
        errors: outcome.errors,
        audioStatus: audioJobs.length > 0 ? 'audio_pending' : 'none',
        audioPending: audioJobs.length,
      })
      .returning({ id: contentImports.id });
    const importId = (row as { id: number }).id;
    await this.audit.log(this.db, {
      adminUserId: adminId,
      action: 'content_import',
      targetType: 'content_import',
      targetId: importId,
      payload: {
        type,
        file_name: name,
        dry_run: dryRun,
        status: outcome.status,
        counts: outcome.counts,
      },
    });

    if (outcome.status === 'applied') {
      this.lessonContent.invalidate();
      if (audioJobs.length > 0) {
        await this.queues.tts.addBulk(
          audioJobs.map((j) => ({
            name: 'tts',
            data: { ...j, importId },
            opts: { jobId: `tts-${j.kind}-${j.id}-${importId}` },
          })),
        );
      }
    }

    return {
      import_id: importId,
      type,
      dry_run: dryRun,
      status: outcome.status,
      counts: outcome.counts,
      errors: outcome.errors.slice(0, ERRORS_IN_RESPONSE),
      audio_jobs: audioJobs.length,
    };
  }
}
