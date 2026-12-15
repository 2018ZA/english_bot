import {
  type ContentError,
  type ContentType,
  GRAMMAR_SECTION_TITLES,
  GRAMMAR_SECTIONS,
  type GrammarSectionType,
  type ItemOf,
  type Level,
  parseContentFile,
  validateBundle,
} from '@english-bot/content-schema';
import { and, eq, inArray, notInArray, sql } from 'drizzle-orm';
import {
  exercises,
  grammarLessons,
  grammarSections,
  topicWords,
  topics,
  wordExamples,
  words,
} from '../../db/schema';
import type { Db, DbTx } from '../../infra/database';

export interface ImportCounts {
  created: number;
  updated: number;
  unchanged: number;
  errors: number;
}

export interface ImportOutcome {
  status: 'validated' | 'applied' | 'failed';
  counts: ImportCounts;
  errors: ContentError[];
  /** Слова и примеры без аудио, для которых нужна озвучка (CNT-04). */
  needAudio: { kind: 'word' | 'example'; id: number; text: string }[];
}

/** Заголовок и порядок раздела — из пакета content-schema (порядок курса). */
const sectionMeta = (type: GrammarSectionType) => ({
  title: GRAMMAR_SECTION_TITLES[type],
  sort: GRAMMAR_SECTIONS.indexOf(type) + 1,
});

/** Каноническое представление для сравнения «изменилось ли» (повторный импорт → unchanged). */
const fingerprint = (value: unknown): string => JSON.stringify(value);

class DryRunRollback extends Error {}

/**
 * Импорт контента (ADM-05, CNT-01): валидация схемой, межфайловые проверки и транзакционная
 * запись всего файла. При dry_run изменения считаются в транзакции и откатываются.
 */
export class ContentImporter {
  constructor(private readonly db: Db) {}

  async run<T extends ContentType>(
    type: T,
    fileName: string,
    content: string,
    dryRun: boolean,
  ): Promise<ImportOutcome> {
    const parsed = parseContentFile(type, fileName, content.replace(/^\uFEFF/, ''));
    const errors = [...parsed.errors];
    if (errors.length === 0)
      errors.push(
        ...(await this.bundleErrors(
          type,
          parsed.items.map((i) => i.item),
        )),
      );
    if (errors.length > 0) {
      return {
        status: 'failed',
        counts: { created: 0, updated: 0, unchanged: 0, errors: errors.length },
        errors,
        needAudio: [],
      };
    }

    let outcome: ImportOutcome | null = null;
    try {
      await this.db.transaction(async (tx) => {
        const counts: ImportCounts = { created: 0, updated: 0, unchanged: 0, errors: 0 };
        const needAudio: ImportOutcome['needAudio'] = [];
        for (const { item } of parsed.items) {
          const result = await this.applyItem(tx, type, item, needAudio);
          counts[result] += 1;
        }
        outcome = { status: dryRun ? 'validated' : 'applied', counts, errors: [], needAudio };
        if (dryRun) throw new DryRunRollback();
      });
    } catch (error) {
      if (!(error instanceof DryRunRollback)) throw error;
    }
    return outcome as unknown as ImportOutcome;
  }

  private async bundleErrors(type: ContentType, items: unknown[]): Promise<ContentError[]> {
    if (type === 'topics') {
      const known = await this.db.select({ key: words.key, level: words.level }).from(words);
      return validateBundle(
        { topics: items as ItemOf<'topics'>[] },
        new Map(known.map((w) => [w.key, w.level as Level])),
      );
    }
    if (type === 'placement') return validateBundle({ placement: items as ItemOf<'placement'>[] });
    return [];
  }

  private applyItem(
    tx: DbTx,
    type: ContentType,
    item: unknown,
    needAudio: ImportOutcome['needAudio'],
  ): Promise<'created' | 'updated' | 'unchanged'> {
    switch (type) {
      case 'words':
        return this.applyWord(tx, item as ItemOf<'words'>, needAudio);
      case 'topics':
        return this.applyTopic(tx, item as ItemOf<'topics'>);
      case 'grammar':
        return this.applyLesson(tx, item as ItemOf<'grammar'>);
      case 'placement':
        return this.applyPlacement(tx, item as ItemOf<'placement'>);
    }
  }

  private async applyWord(tx: DbTx, w: ItemOf<'words'>, needAudio: ImportOutcome['needAudio']) {
    const values = {
      key: w.key,
      textEn: w.text_en,
      ipa: w.ipa,
      translationsRu: w.translations_ru,
      partOfSpeech: w.part_of_speech,
      level: w.level,
      frequencyRank: w.frequency_rank,
      imageUrl: w.image_url ?? null,
      sourceName: w.source.name,
      license: w.source.license,
      author: w.source.author ?? null,
      sourceUrl: w.source.url,
      isPublished: true,
    };
    const [existing] = await tx.select().from(words).where(eq(words.key, w.key));
    const oldExamples = existing
      ? await tx
          .select()
          .from(wordExamples)
          .where(eq(wordExamples.wordId, existing.id))
          .orderBy(wordExamples.sortOrder, wordExamples.id)
      : [];
    // Аудио перегенерируется только при изменении текста (CNT-04): существующий URL сохраняется.
    const oldExampleAudio = new Map(oldExamples.map((e) => [e.textEn, e.audioUrl]));
    const examples = w.examples.map((e, i) => ({
      textEn: e.text_en,
      textRu: e.text_ru,
      audioUrl: oldExampleAudio.get(e.text_en) ?? null,
      sourceName: e.source.name,
      license: e.source.license,
      author: e.source.author ?? null,
      sourceUrl: e.source.url,
      sortOrder: i,
    }));
    const audioUrl =
      w.audio_url ?? (existing && existing.textEn === w.text_en ? existing.audioUrl : null);
    const exampleKeys = Object.keys(examples[0] ?? {}) as (keyof (typeof examples)[number])[];

    let wordId: number;
    if (existing) {
      const before = fingerprint({
        ...pick(existing, Object.keys(values) as (keyof typeof values)[]),
        audioUrl: existing.audioUrl,
        examples: oldExamples.map((e) => pick(e, exampleKeys)),
      });
      if (before === fingerprint({ ...values, audioUrl, examples })) {
        // Записи без аудио озвучиваются и при повторном импорте (например, после сида из CLI без TTS).
        if (!existing.audioUrl)
          needAudio.push({ kind: 'word', id: existing.id, text: existing.textEn });
        for (const e of oldExamples)
          if (!e.audioUrl) needAudio.push({ kind: 'example', id: e.id, text: e.textEn });
        return 'unchanged';
      }
      wordId = existing.id;
      await tx
        .update(words)
        .set({ ...values, audioUrl, updatedAt: new Date() })
        .where(eq(words.id, wordId));
      await tx.delete(wordExamples).where(eq(wordExamples.wordId, wordId));
    } else {
      const [created] = await tx
        .insert(words)
        .values({ ...values, audioUrl })
        .returning({ id: words.id });
      wordId = (created as { id: number }).id;
    }
    const inserted = await tx
      .insert(wordExamples)
      .values(examples.map((e) => ({ ...e, wordId })))
      .returning({
        id: wordExamples.id,
        text: wordExamples.textEn,
        audioUrl: wordExamples.audioUrl,
      });
    if (!audioUrl) needAudio.push({ kind: 'word', id: wordId, text: w.text_en });
    for (const e of inserted)
      if (!e.audioUrl) needAudio.push({ kind: 'example', id: e.id, text: e.text });
    return existing ? 'updated' : 'created';
  }

  private async applyTopic(tx: DbTx, t: ItemOf<'topics'>) {
    const values = {
      slug: t.slug,
      titleRu: t.title_ru,
      descriptionRu: t.description_ru,
      icon: t.icon,
      level: t.level,
      sortOrder: t.sort_order,
      isPublished: t.is_published,
    };
    const wordRows = await tx
      .select({ id: words.id, key: words.key })
      .from(words)
      .where(inArray(words.key, t.words));
    const idByKey = new Map(wordRows.map((r) => [r.key, r.id]));
    const links = t.words.map((key, i) => ({ wordId: idByKey.get(key) as number, sortOrder: i }));
    const [existing] = await tx.select().from(topics).where(eq(topics.slug, t.slug));
    if (existing) {
      const oldLinks = await tx
        .select({ wordId: topicWords.wordId, sortOrder: topicWords.sortOrder })
        .from(topicWords)
        .where(eq(topicWords.topicId, existing.id))
        .orderBy(topicWords.sortOrder);
      const before = fingerprint({
        ...pick(existing, Object.keys(values) as (keyof typeof values)[]),
        links: oldLinks,
      });
      if (before === fingerprint({ ...values, links })) return 'unchanged';
      await tx
        .update(topics)
        .set({ ...values, updatedAt: new Date() })
        .where(eq(topics.id, existing.id));
      await tx.delete(topicWords).where(eq(topicWords.topicId, existing.id));
      await tx.insert(topicWords).values(links.map((l) => ({ ...l, topicId: existing.id })));
      return 'updated';
    }
    const [created] = await tx.insert(topics).values(values).returning({ id: topics.id });
    await tx
      .insert(topicWords)
      .values(links.map((l) => ({ ...l, topicId: (created as { id: number }).id })));
    return 'created';
  }

  private async sectionId(
    tx: DbTx,
    type: GrammarSectionType,
    cheatsheet: string | undefined,
  ): Promise<{ id: number; changed: boolean }> {
    const meta = sectionMeta(type);
    const [existing] = await tx
      .select()
      .from(grammarSections)
      .where(eq(grammarSections.type, type));
    if (!existing) {
      const [created] = await tx
        .insert(grammarSections)
        .values({ type, titleRu: meta.title, sortOrder: meta.sort, cheatsheetMd: cheatsheet ?? '' })
        .returning({ id: grammarSections.id });
      return { id: (created as { id: number }).id, changed: true };
    }
    const patch = {
      ...(cheatsheet !== undefined && cheatsheet !== existing.cheatsheetMd
        ? { cheatsheetMd: cheatsheet }
        : {}),
      ...(existing.titleRu !== meta.title ? { titleRu: meta.title } : {}),
      ...(existing.sortOrder !== meta.sort ? { sortOrder: meta.sort } : {}),
    };
    if (Object.keys(patch).length > 0) {
      await tx
        .update(grammarSections)
        .set({ ...patch, updatedAt: new Date() })
        .where(eq(grammarSections.id, existing.id));
      return { id: existing.id, changed: true };
    }
    return { id: existing.id, changed: false };
  }

  private async applyLesson(tx: DbTx, l: ItemOf<'grammar'>) {
    const section = await this.sectionId(tx, l.section, l.section_cheatsheet_md);
    const values = {
      sectionId: section.id,
      slug: l.slug,
      title: l.title,
      theoryMd: l.theory_md,
      level: l.level,
      sortOrder: l.sort_order,
      isComparison: l.is_comparison,
      isPublished: true,
    };
    const [existing] = await tx
      .select()
      .from(grammarLessons)
      .where(eq(grammarLessons.slug, l.slug));
    let lessonId: number;
    let changed = section.changed;
    if (existing) {
      lessonId = existing.id;
      if (
        fingerprint(pick(existing, Object.keys(values) as (keyof typeof values)[])) !==
        fingerprint(values)
      ) {
        await tx
          .update(grammarLessons)
          .set({ ...values, updatedAt: new Date() })
          .where(eq(grammarLessons.id, lessonId));
        changed = true;
      }
    } else {
      const [created] = await tx
        .insert(grammarLessons)
        .values(values)
        .returning({ id: grammarLessons.id });
      lessonId = (created as { id: number }).id;
    }
    for (const ex of l.exercises) {
      const exValues = {
        key: ex.key,
        lessonId,
        purpose: 'lesson',
        level: l.level,
        type: ex.type,
        prompt: ex.prompt,
        options: ex.options,
        answers: ex.answers,
        explanation: ex.explanation,
        ruleAnchor: ex.rule_anchor,
        isPublished: true,
      };
      changed = (await this.upsertExercise(tx, exValues)) || changed;
    }
    // Упражнения, исчезнувшие из файла, снимаются с публикации (на них ссылаются прошлые попытки).
    const removed = await tx
      .update(exercises)
      .set({ isPublished: false, updatedAt: new Date() })
      .where(
        and(
          eq(exercises.lessonId, lessonId),
          eq(exercises.isPublished, true),
          notInArray(
            exercises.key,
            l.exercises.map((e) => e.key),
          ),
        ),
      )
      .returning({ id: exercises.id });
    if (removed.length > 0) changed = true;
    if (!existing) return 'created';
    return changed ? 'updated' : 'unchanged';
  }

  private async applyPlacement(tx: DbTx, q: ItemOf<'placement'>) {
    const [existing] = await tx
      .select({ id: exercises.id })
      .from(exercises)
      .where(eq(exercises.key, q.key));
    const changed = await this.upsertExercise(tx, {
      key: q.key,
      lessonId: null,
      purpose: 'placement',
      level: q.level,
      type: q.type,
      prompt: q.prompt,
      options: q.options,
      answers: q.answers,
      explanation: q.explanation,
      ruleAnchor: null,
      isPublished: true,
    });
    if (!existing) return 'created';
    return changed ? 'updated' : 'unchanged';
  }

  /** Вставка или обновление упражнения по ключу; true — если запись создана или изменена. */
  private async upsertExercise(
    tx: DbTx,
    values: typeof exercises.$inferInsert & { key: string },
  ): Promise<boolean> {
    const [existing] = await tx.select().from(exercises).where(eq(exercises.key, values.key));
    if (!existing) {
      await tx.insert(exercises).values(values);
      return true;
    }
    if (
      fingerprint(pick(existing, Object.keys(values) as (keyof typeof existing)[])) ===
      fingerprint(values)
    )
      return false;
    await tx
      .update(exercises)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(exercises.id, existing.id));
    return true;
  }
}

function pick<T extends object, K extends keyof T>(obj: T, keys: K[]): Pick<T, K> {
  const out = {} as Pick<T, K>;
  for (const k of keys) out[k] = obj[k];
  return out;
}

/** Для скриптов: число записей в таблицах контента. */
export async function contentCounts(db: Db) {
  const { rows } = await db.execute<{
    words: number;
    topics: number;
    lessons: number;
    exercises: number;
  }>(sql`
    SELECT (SELECT COUNT(*)::int FROM words) AS words, (SELECT COUNT(*)::int FROM topics) AS topics,
           (SELECT COUNT(*)::int FROM grammar_lessons) AS lessons, (SELECT COUNT(*)::int FROM exercises) AS exercises`);
  return rows[0];
}
