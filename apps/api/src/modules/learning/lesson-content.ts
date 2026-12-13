import { Inject, Injectable } from '@nestjs/common';
import type { Level } from '@english-bot/api-contract';
import { sql } from 'drizzle-orm';
import type { DistractorWord, LessonWord } from '../../domain/lesson-builder';
import { DB, type Db, type DbExecutor } from '../../infra/database';

const POOL_TTL_MS = 5 * 60_000;

type WordWithExample = {
  id: number;
  text_en: string;
  translations_ru: string[];
  part_of_speech: string;
  level: Level;
  audio_url: string | null;
  ipa: string;
  image_url: string | null;
  ex_text_en: string | null;
  ex_text_ru: string | null;
  ex_audio_url: string | null;
};

export type FullWord = LessonWord & { ipa: string; image_url: string | null };

/** Загрузка слов урока и кеш пула дистракторов (сбрасывается при импорте контента). */
@Injectable()
export class LessonContent {
  private pool: { at: number; words: DistractorWord[]; known: Set<string> } | null = null;

  constructor(@Inject(DB) private readonly db: Db) {}

  invalidate(): void {
    this.pool = null;
  }

  async distractorPool(): Promise<DistractorWord[]> {
    return (await this.loadPool()).words;
  }

  /** Введено ли существующее слово базы (для правила опечаток, методист п. i). */
  async isKnownWord(normalized: string): Promise<boolean> {
    return (await this.loadPool()).known.has(normalized);
  }

  private async loadPool() {
    if (this.pool && Date.now() - this.pool.at < POOL_TTL_MS) return this.pool;
    const result = await this.db.execute<{
      id: number;
      text_en: string;
      translation: string;
      part_of_speech: string;
      level: Level;
    }>(
      sql`SELECT id, text_en, translations_ru[1] AS translation, part_of_speech, level FROM words WHERE is_published`,
    );
    this.pool = {
      at: Date.now(),
      words: result.rows,
      known: new Set(result.rows.map((w) => w.text_en.toLowerCase())),
    };
    return this.pool;
  }

  /** Слова с первым примером (по sort_order) в порядке переданных id. */
  async words(executor: DbExecutor, ids: readonly number[]): Promise<FullWord[]> {
    if (ids.length === 0) return [];
    const result = await executor.execute<WordWithExample>(sql`
      SELECT w.id, w.text_en, w.translations_ru, w.part_of_speech, w.level, w.audio_url, w.ipa, w.image_url,
             e.text_en AS ex_text_en, e.text_ru AS ex_text_ru, e.audio_url AS ex_audio_url
      FROM words w
      LEFT JOIN LATERAL (
        SELECT text_en, text_ru, audio_url FROM word_examples
        WHERE word_id = w.id ORDER BY sort_order, id LIMIT 1
      ) e ON TRUE
      WHERE w.id IN (${sql.join(
        ids.map((id) => sql`${id}`),
        sql`, `,
      )})`);
    const byId = new Map(result.rows.map((r) => [r.id, r]));
    return ids
      .map((id) => byId.get(id))
      .filter((r): r is WordWithExample => r !== undefined)
      .map((r) => ({
        id: r.id,
        text_en: r.text_en,
        translations_ru: r.translations_ru,
        part_of_speech: r.part_of_speech,
        level: r.level,
        audio_url: r.audio_url,
        ipa: r.ipa,
        image_url: r.image_url,
        example:
          r.ex_text_en && r.ex_text_ru
            ? { text_en: r.ex_text_en, text_ru: r.ex_text_ru, audio_url: r.ex_audio_url }
            : null,
      }));
  }
}
