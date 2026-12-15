import { Inject, Injectable } from '@nestjs/common';
import type {
  GrammarLessonResponse,
  GrammarSectionType,
  GrammarSectionsResponse,
  Level,
  SourcesResponse,
  TopicCard,
  TopicDetail,
} from '@english-bot/api-contract';
import { LEVELS } from '@english-bot/api-contract';
import { type SQL, sql } from 'drizzle-orm';
import { AppError } from '../../common/app-error';
import { GRAMMAR_REVIEW_EVERY } from '../../domain/daily-plan';
import { DB, type Db, type DbExecutor } from '../../infra/database';
import { CONTENT_SOURCES } from './sources';

export interface RecommendedTopic {
  id: number;
  title: string;
  level: Level;
  progress_pct: number;
}

type TopicRow = {
  id: number;
  slug: string;
  title_ru: string;
  description_ru: string;
  icon: string;
  level: Level;
  words_total: number;
  words_learned: number;
  words_started: number;
  /** Слова не выше уровня пользователя, которые он ещё не начал (только при переданном уровне). */
  words_open: number;
};

type LessonRow = {
  id: number;
  section_id: number;
  section_type: GrammarSectionType;
  section_title: string;
  slug: string;
  title: string;
  level: Level;
  is_comparison: boolean;
  status: 'failed' | 'passed' | null;
  best_accuracy: number | null;
  passed_at: Date | null;
};

export const progressPct = (learned: number, total: number): number =>
  total > 0 ? Math.floor((learned / total) * 100) : 0;

/** Экранирование спецсимволов LIKE. */
export const escapeLike = (value: string): string => value.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Каталог тем, грамматика и источники (BE-07, BE-08). Прогресс по слову общий для всех тем. */
@Injectable()
export class ContentService {
  constructor(@Inject(DB) private readonly db: Db) {}

  private async topicRows(
    executor: DbExecutor,
    userId: number,
    where: SQL = sql`TRUE`,
    userLevel?: Level,
  ): Promise<TopicRow[]> {
    const openFilter = userLevel ? sql`w.level <= ${userLevel}` : sql`FALSE`;
    const result = await executor.execute<TopicRow>(sql`
      SELECT t.id, t.slug, t.title_ru, t.description_ru, t.icon, t.level,
             COUNT(w.id)::int AS words_total,
             COUNT(uw.word_id) FILTER (WHERE uw.status = 'learned')::int AS words_learned,
             COUNT(uw.word_id)::int AS words_started,
             COUNT(w.id) FILTER (WHERE uw.word_id IS NULL AND ${openFilter})::int AS words_open
      FROM topics t
      LEFT JOIN topic_words tw ON tw.topic_id = t.id
      LEFT JOIN words w ON w.id = tw.word_id AND w.is_published
      LEFT JOIN user_words uw ON uw.word_id = w.id AND uw.user_id = ${userId}
      WHERE t.is_published AND ${where}
      GROUP BY t.id
      ORDER BY t.sort_order, t.id`);
    return result.rows;
  }

  private toCard(row: TopicRow): TopicCard {
    return {
      id: row.id,
      slug: row.slug,
      title: row.title_ru,
      description: row.description_ru,
      icon: row.icon,
      level: row.level,
      words_total: row.words_total,
      words_learned: row.words_learned,
      progress_pct: progressPct(row.words_learned, row.words_total),
    };
  }

  async listTopics(userId: number, filter: { level?: Level; q?: string }): Promise<{ items: TopicCard[] }> {
    const conditions: SQL[] = [];
    // Тема охватывает несколько уровней (ADR-0011): фильтр — «в теме есть слова этого уровня».
    if (filter.level)
      conditions.push(sql`EXISTS (
        SELECT 1 FROM topic_words ftw JOIN words fw ON fw.id = ftw.word_id AND fw.is_published
        WHERE ftw.topic_id = t.id AND fw.level = ${filter.level})`);
    if (filter.q) conditions.push(sql`t.title_ru ILIKE ${`%${escapeLike(filter.q)}%`}`);
    const where = conditions.length ? sql.join(conditions, sql` AND `) : sql`TRUE`;
    const rows = await this.topicRows(this.db, userId, where);
    return { items: rows.map((r) => this.toCard(r)) };
  }

  async getTopic(userId: number, topicId: number): Promise<TopicDetail> {
    const [row] = await this.topicRows(this.db, userId, sql`t.id = ${topicId}`);
    if (!row) throw new AppError('TOPIC_NOT_FOUND', 'Тема не найдена');
    const words = await this.db.execute<{
      id: number;
      text_en: string;
      ipa: string;
      translations_ru: string[];
      part_of_speech: string;
      level: Level;
      audio_url: string | null;
      status: 'learning' | 'learned' | null;
    }>(sql`
      SELECT w.id, w.text_en, w.ipa, w.translations_ru, w.part_of_speech, w.level, w.audio_url, uw.status
      FROM topic_words tw
      JOIN words w ON w.id = tw.word_id AND w.is_published
      LEFT JOIN user_words uw ON uw.word_id = w.id AND uw.user_id = ${userId}
      WHERE tw.topic_id = ${topicId}
      ORDER BY tw.sort_order, w.id`);
    return {
      ...this.toCard(row),
      words_new: row.words_total - row.words_started,
      words: words.rows.map((w) => ({ ...w, status: w.status ?? 'new' })),
    };
  }

  /**
   * Рекомендованная тема (BE-13): тема, где у пользователя есть новые слова его уровня или ниже —
   * сначала начатая, затем первая по sort_order. Уровень темы — уровень входа (ADR-0011), поэтому
   * отбор идёт по словам, а не по уровню темы.
   */
  async recommendedTopic(executor: DbExecutor, userId: number, level: Level): Promise<RecommendedTopic | null> {
    const rows = await this.topicRows(executor, userId, sql`TRUE`, level);
    const best =
      rows.find((r) => r.words_open > 0 && r.words_started > 0) ?? rows.find((r) => r.words_open > 0);
    if (!best) return null;
    return { id: best.id, title: best.title_ru, level: best.level, progress_pct: progressPct(best.words_learned, best.words_total) };
  }

  /** Прогресс по начатым темам (BE-14). */
  async startedTopics(userId: number): Promise<{ topic_id: number; title: string; progress_pct: number }[]> {
    const rows = await this.topicRows(this.db, userId);
    return rows
      .filter((r) => r.words_started > 0)
      .map((r) => ({ topic_id: r.id, title: r.title_ru, progress_pct: progressPct(r.words_learned, r.words_total) }));
  }

  // --- Грамматика ------------------------------------------------------------------------------

  async lessonRows(executor: DbExecutor, userId: number, where: SQL = sql`TRUE`): Promise<LessonRow[]> {
    const result = await executor.execute<LessonRow>(sql`
      SELECT l.id, l.section_id, s.type AS section_type, s.title_ru AS section_title, l.slug, l.title,
             l.level, l.is_comparison, p.status, p.best_accuracy, p.passed_at
      FROM grammar_lessons l
      JOIN grammar_sections s ON s.id = l.section_id
      LEFT JOIN user_grammar_progress p ON p.lesson_id = l.id AND p.user_id = ${userId}
      WHERE l.is_published AND ${where}
      ORDER BY s.sort_order, l.sort_order, l.id`);
    return result.rows.map((r) => ({ ...r, best_accuracy: r.best_accuracy === null ? null : Number(r.best_accuracy) }));
  }

  async sections(userId: number): Promise<GrammarSectionsResponse> {
    const sections = await this.db.execute<{ id: number; type: GrammarSectionType; title_ru: string }>(
      sql`SELECT id, type, title_ru FROM grammar_sections ORDER BY sort_order, id`,
    );
    const lessons = await this.lessonRows(this.db, userId);
    return {
      sections: sections.rows.map((s) => {
        const own = lessons.filter((l) => l.section_id === s.id);
        const passed = own.filter((l) => l.status === 'passed').length;
        return {
          id: s.id,
          type: s.type,
          title: s.title_ru,
          lessons_total: own.length,
          lessons_passed: passed,
          grammar_review_available: passed >= 2,
          lessons: own.map((l) => ({
            id: l.id,
            slug: l.slug,
            title: l.title,
            level: l.level,
            is_comparison: l.is_comparison,
            status: l.status ?? 'not_started',
            best_accuracy: l.best_accuracy,
          })),
        };
      }),
    };
  }

  async lesson(userId: number, lessonId: number): Promise<GrammarLessonResponse> {
    const result = await this.db.execute<LessonRow & { theory_md: string; exercises_count: number }>(sql`
      SELECT l.id, l.slug, l.title, s.type AS section_type, l.level, l.is_comparison, l.theory_md,
             p.status, p.best_accuracy,
             (SELECT COUNT(*)::int FROM exercises e WHERE e.lesson_id = l.id AND e.is_published) AS exercises_count
      FROM grammar_lessons l
      JOIN grammar_sections s ON s.id = l.section_id
      LEFT JOIN user_grammar_progress p ON p.lesson_id = l.id AND p.user_id = ${userId}
      WHERE l.id = ${lessonId} AND l.is_published`);
    const row = result.rows[0];
    if (!row) throw new AppError('LESSON_NOT_FOUND', 'Урок не найден');
    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      section: row.section_type,
      level: row.level,
      is_comparison: row.is_comparison,
      theory_md: row.theory_md,
      exercises_count: row.exercises_count,
      status: row.status ?? 'not_started',
      best_accuracy: row.best_accuracy === null ? null : Number(row.best_accuracy),
    };
  }

  async cheatsheet(section: GrammarSectionType) {
    const result = await this.db.execute<{ title_ru: string; cheatsheet_md: string }>(
      sql`SELECT title_ru, cheatsheet_md FROM grammar_sections WHERE type = ${section}`,
    );
    const row = result.rows[0];
    if (!row) throw new AppError('NOT_FOUND', 'Раздел не найден');
    return { section, title: row.title_ru, cheatsheet_md: row.cheatsheet_md };
  }

  /**
   * Следующий урок грамматики (BE-13 с уточнением методиста): первый непройденный урок каждого
   * раздела; рекомендуется тот, у которого уровень ниже, при равенстве — раздел «Времена».
   */
  async nextGrammarLesson(executor: DbExecutor, userId: number) {
    const lessons = await this.lessonRows(executor, userId);
    const firstPerSection = new Map<number, LessonRow>();
    for (const l of lessons) {
      if (l.status !== 'passed' && !firstPerSection.has(l.section_id)) firstPerSection.set(l.section_id, l);
    }
    const candidates = [...firstPerSection.values()];
    // lessons уже отсортированы по разделам (tenses раньше modals), сортировка стабильна.
    candidates.sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level));
    const next = candidates[0];
    return next ? { id: next.id, title: next.title, section: next.section_type } : null;
  }

  /**
   * Раздел, где пора смешанная практика (методист, п. f): пройдено ≥ 2 уроков и после последней
   * завершённой практики раздела пройдено ещё ≥ 2 новых урока. Если все уроки грамматики пройдены —
   * первый раздел с доступной практикой (BE-13).
   */
  async grammarReviewDue(executor: DbExecutor, userId: number, allPassed: boolean): Promise<number | null> {
    const result = await executor.execute<{ section_id: number; passed: number; since_review: number }>(sql`
      SELECT l.section_id,
             COUNT(*) FILTER (WHERE p.status = 'passed')::int AS passed,
             COUNT(*) FILTER (
               WHERE p.status = 'passed' AND p.passed_at > COALESCE((
                 SELECT MAX(a.finished_at) FROM lesson_attempts a
                 WHERE a.user_id = ${userId} AND a.kind = 'grammar_review' AND a.status = 'finished'
                   AND a.section_id = l.section_id), '-infinity')
             )::int AS since_review
      FROM grammar_lessons l
      JOIN grammar_sections s ON s.id = l.section_id
      LEFT JOIN user_grammar_progress p ON p.lesson_id = l.id AND p.user_id = ${userId}
      WHERE l.is_published
      GROUP BY l.section_id, s.sort_order
      ORDER BY s.sort_order`);
    const rows = result.rows;
    const due = rows.find((r) => r.passed >= 2 && r.since_review >= GRAMMAR_REVIEW_EVERY);
    if (due) return due.section_id;
    if (allPassed) return rows.find((r) => r.passed >= 2)?.section_id ?? null;
    return null;
  }

  async sources(): Promise<SourcesResponse> {
    const result = await this.db.execute<{ source_name: string; license: string; source_url: string }>(sql`
      SELECT DISTINCT source_name, license, source_url FROM (
        SELECT source_name, license, source_url FROM words WHERE is_published
        UNION SELECT source_name, license, source_url FROM word_examples
      ) s ORDER BY source_name`);
    const known = new Set(CONTENT_SOURCES.map((s) => s.name));
    const extra = result.rows
      .filter((r) => !known.has(r.source_name))
      .map((r) => ({
        name: r.source_name,
        what: 'Словарные статьи и примеры',
        license: r.license,
        citation: null,
        url: r.source_url.startsWith('http') ? r.source_url : null,
      }));
    return { items: [...CONTENT_SOURCES, ...extra] };
  }
}
