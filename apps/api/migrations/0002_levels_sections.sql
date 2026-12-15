-- ADR-0011: уровни C1–C2 (Octanove C1/C2) и разделы грамматики, заданные контентом.
ALTER TABLE users DROP CONSTRAINT users_level_check;
ALTER TABLE users ADD CONSTRAINT users_level_check
  CHECK (level IN ('A1', 'A2', 'B1', 'B2', 'C1', 'C2'));

ALTER TABLE topics DROP CONSTRAINT topics_level_check;
ALTER TABLE topics ADD CONSTRAINT topics_level_check
  CHECK (level IN ('A1', 'A2', 'B1', 'B2', 'C1', 'C2'));

ALTER TABLE words DROP CONSTRAINT words_level_check;
ALTER TABLE words ADD CONSTRAINT words_level_check
  CHECK (level IN ('A1', 'A2', 'B1', 'B2', 'C1', 'C2'));

ALTER TABLE grammar_lessons DROP CONSTRAINT grammar_lessons_level_check;
ALTER TABLE grammar_lessons ADD CONSTRAINT grammar_lessons_level_check
  CHECK (level IN ('A1', 'A2', 'B1', 'B2', 'C1', 'C2'));

ALTER TABLE exercises DROP CONSTRAINT exercises_level_check;
ALTER TABLE exercises ADD CONSTRAINT exercises_level_check
  CHECK (level IN ('A1', 'A2', 'B1', 'B2', 'C1', 'C2'));

-- Список разделов задаёт пакет content-schema (GRAMMAR_SECTIONS); в БД — только формат.
ALTER TABLE grammar_sections DROP CONSTRAINT grammar_sections_type_check;
ALTER TABLE grammar_sections ADD CONSTRAINT grammar_sections_type_check
  CHECK (type ~ '^[a-z]+(-[a-z]+)*$');

-- Подбор слов урока по уровню внутри темы (сессии kind = words).
CREATE INDEX topic_words_topic_sort_idx ON topic_words (topic_id, sort_order);
