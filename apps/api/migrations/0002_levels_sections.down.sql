-- Откат с потерей точности: уровни C1/C2 сворачиваются в B2.
-- Разделы грамматики новых типов молча не удаляются — откат останавливается с ошибкой.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM grammar_sections WHERE type NOT IN ('tenses', 'modals')) THEN
    RAISE EXCEPTION 'Откат 0002 невозможен: в БД есть разделы грамматики новых типов. Удалите их или восстановите БД из резервной копии.';
  END IF;
END $$;

UPDATE users SET level = 'B2' WHERE level IN ('C1', 'C2');
UPDATE words SET level = 'B2' WHERE level IN ('C1', 'C2');
UPDATE topics SET level = 'B2' WHERE level IN ('C1', 'C2');
UPDATE grammar_lessons SET level = 'B2' WHERE level IN ('C1', 'C2');
UPDATE exercises SET level = 'B2' WHERE level IN ('C1', 'C2');

DROP INDEX IF EXISTS topic_words_topic_sort_idx;

ALTER TABLE grammar_sections DROP CONSTRAINT grammar_sections_type_check;
ALTER TABLE grammar_sections ADD CONSTRAINT grammar_sections_type_check
  CHECK (type IN ('tenses', 'modals'));

ALTER TABLE exercises DROP CONSTRAINT exercises_level_check;
ALTER TABLE exercises ADD CONSTRAINT exercises_level_check CHECK (level IN ('A1', 'A2', 'B1', 'B2'));

ALTER TABLE grammar_lessons DROP CONSTRAINT grammar_lessons_level_check;
ALTER TABLE grammar_lessons ADD CONSTRAINT grammar_lessons_level_check
  CHECK (level IN ('A1', 'A2', 'B1', 'B2'));

ALTER TABLE words DROP CONSTRAINT words_level_check;
ALTER TABLE words ADD CONSTRAINT words_level_check CHECK (level IN ('A1', 'A2', 'B1', 'B2'));

ALTER TABLE topics DROP CONSTRAINT topics_level_check;
ALTER TABLE topics ADD CONSTRAINT topics_level_check CHECK (level IN ('A1', 'A2', 'B1', 'B2'));

ALTER TABLE users DROP CONSTRAINT users_level_check;
ALTER TABLE users ADD CONSTRAINT users_level_check CHECK (level IN ('A1', 'A2', 'B1', 'B2'));
