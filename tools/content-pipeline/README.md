# Контент-пайплайн

Собирает словарь из открытых источников в формат импорта CNT-01 ([формат](../../docs/content-format/README.md)).
Почему так устроен — [ADR-0007](../../docs/adr/0007-content-pipeline.md).

| Шаг | Задача | Вход | Выход |
| --- | --- | --- | --- |
| `words` | CNT-02 | CEFR-J 1.5 (CSV), дамп kaikki.org (JSONL или `.jsonl.gz`), частотный список (необязательно) | черновик слов без примеров + отчёт |
| `examples` | CNT-03 | черновик, CEFR-J, выгрузки Tatoeba | черновик с примерами + отчёт |
| `export` | CNT-01 | черновик, вычитанный файл `words.json` (необязательно) | файл импорта `words` |

Черновик — JSON `{ "type": "words-draft", "items": [...] }`: записи формата CNT-01 с полем `flags`:

| Флаг | Значение |
| --- | --- |
| `needs_review` | Нет перевода или транскрипции: нужна ручная правка |
| `no_translation`, `no_ipa` | Чего именно не хватает |
| `needs_example` | Не нашлось примера: добавить вручную |

В файл импорта попадают только записи без флагов, прошедшие схему.

## Источники

Ссылки, лицензии и хеши — в [`sources.lock.json`](sources.lock.json).

| Источник | Что берём | Лицензия |
| --- | --- | --- |
| [CEFR-J Wordlist 1.5](https://www.cefr-j.org/download.html) | слова A1–B2 с уровнем и частью речи | с указанием авторства: «The CEFR-J Wordlist Version 1.5. Compiled by Yukio Tono, Tokyo University of Foreign Studies» |
| [kaikki.org](https://kaikki.org/dictionary/English/) (Wiktionary) | IPA (сначала британская), 1–3 перевода на русский | CC BY-SA 4.0 |
| [Tatoeba](https://tatoeba.org/en/downloads) | пары предложений EN–RU | CC BY 2.0 FR, CC0 1.0 |

Закрытые словари (Oxford, Cambridge, Lingvo, Multitran и т. п.) не используются.

Нужные файлы Tatoeba (распаковать в один каталог): `sentences_detailed.csv`, `links.csv`; необязательные —
`sentences_CC0.csv` (лицензия CC0 для перечисленных предложений) и `tags.csv` (исключаются предложения с тегами
`@change`, `@check`, `@delete`, `@needs native check`; тег `OK` повышает приоритет).

## Запуск

Пути считаются от каталога, из которого вызвана команда.

```bash
# 1. Первый запуск на новых файлах: зафиксировать их хеши
pnpm content:pipeline words --cefrj data/cefrj-1.5.csv --kaikki data/kaikki-en.jsonl.gz \
  --out out/words.draft.json --report out/words.report.json --update-lock

# 2. Примеры из Tatoeba
pnpm content:pipeline examples --words out/words.draft.json --cefrj data/cefrj-1.5.csv \
  --tatoeba data/tatoeba --out out/words.draft.json --report out/examples.report.json --update-lock

# 3. Файл импорта: вычитанные методистом записи (--base) имеют приоритет
pnpm content:pipeline export --words out/words.draft.json --base content/words/words.json \
  --out out/words.json

# 4. Проверка и импорт
pnpm content:validate
pnpm content:import            # dry run
```

Повторный запуск без `--update-lock` сверяет хеши входов с `sources.lock.json` и отказывается работать на других
файлах: результат воспроизводим (тот же вход — побайтно тот же `words.draft.json`).

## Правила

**Слова (CNT-02)**

- Сопоставление CEFR-J и Wiktionary по паре «слово + часть речи»; у слова с несколькими вариантами написания
  (`a.m./A.M./am/AM`) берётся первый. Дубли «слово + часть речи» схлопываются, остаётся меньший уровень.
- IPA: первая британская (`UK`, `Received-Pronunciation`), иначе первая без пометки региона. Только американская —
  слово уходит на проверку.
- Переводы: из значений по порядку, затем общие; до трёх уникальных.
- Частотный ранг: из открытого частотного списка (`--freq`, слово в строке или `слово ранг`), иначе порядок CEFR-J внутри уровня.
- Атрибуция каждого слова: Wiktionary, CC BY-SA 4.0, ссылка на статью.

**Примеры (CNT-03)**

- Английское предложение не длиннее 12 слов; все его леммы есть в CEFR-J с уровнем не выше уровня слова.
  Имена собственные (с заглавной буквы не в начале предложения) и числа допускаются.
- Слово встречается в предложении в любой форме; многословные единицы ищутся как фраза.
- Лицензия CC BY 2.0 FR (нужен автор) или CC0. Аудио Tatoeba не используется.
- Порядок кандидатов: короче → проще по уровню → проверено сообществом → меньший id. Одинаковые тексты не повторяются.
- Атрибуция примера: Tatoeba, лицензии обеих сторон пары, авторы, ссылка `https://tatoeba.org/sentences/show/<id>`.
- Уже существующие примеры сохраняются, всего не больше двух.

## Отчёты

```json
{ "cefrj_version": "1.5", "kaikki_dump_date": "2026-12-01", "total": 7799, "matched": 7310,
  "no_translation": 312, "no_ipa": 177, "needs_review": 489 }
{ "words_total": 7799, "with_1_example": 2104, "with_2_examples": 4870, "needs_example": 825,
  "license_filtered_out": 1311 }
```

## Тесты

`pnpm --filter @english-bot/content-pipeline test` — на фикстурах в `test/fixtures` (фрагменты CEFR-J, kaikki и Tatoeba):
разбор источников, выбор IPA и переводов, лемматизация, фильтры примеров, лицензии, экспорт и CLI целиком,
включая воспроизводимость и проверку хешей.
