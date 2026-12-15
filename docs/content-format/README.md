# Формат файлов контента (CNT-01)

Контент хранится в БД и загружается файлами через админку (`POST /api/v1/admin/content/import`)
или CLI (`pnpm content:import`). Схема и валидатор — пакет `packages/content-schema`; одна и та же
схема используется пайплайном, CLI и эндпоинтом импорта.

Один файл — один тип: `topics`, `words`, `grammar`, `placement`. Файл JSON — это объект
`{ "type": "<тип>", "items": [ ... ] }`. CSV поддерживается для `words` и `topics` (массивы через `|`).

Повторный импорт с тем же естественным ключом обновляет запись, а не создаёт дубль.

## Атрибуция (`source`)

Обязательна у каждого слова и каждого примера (ТЗ 16.2). Без неё строка — ошибка `ATTRIBUTION_MISSING`.

| Поле | Обязательно | Пример |
| --- | --- | --- |
| `name` | да | `Tatoeba`, `Wiktionary (kaikki.org)`, `English Bot methodology team` |
| `license` | да | `CC BY 2.0 FR`, `CC BY-SA 4.0`, `Proprietary (in-house)` |
| `author` | нет (null) | `CK` |
| `url` | да | `https://tatoeba.org/sentences/show/12345` или `urn:english-bot:in-house` |

## `words`

Ключ — `key` = `<text_en>#<part_of_speech>`.

```json
{
  "key": "apple#noun",
  "text_en": "apple",
  "ipa": "/ˈæp.əl/",
  "translations_ru": ["яблоко"],
  "part_of_speech": "noun",
  "level": "A1",
  "frequency_rank": 812,
  "image_url": null,
  "audio_url": null,
  "source": { "name": "English Bot methodology team", "license": "Proprietary (in-house)", "author": null, "url": "urn:english-bot:in-house" },
  "examples": [
    { "text_en": "I eat an apple every day.", "text_ru": "Я ем яблоко каждый день.",
      "source": { "name": "English Bot methodology team", "license": "Proprietary (in-house)", "author": null, "url": "urn:english-bot:in-house" } }
  ]
}
```

- `part_of_speech` ∈ `noun, verb, adjective, adverb, pronoun, preposition, conjunction, determiner, interjection, numeral, phrase`.
- `level` ∈ `A1, A2, B1, B2, C1, C2`; `translations_ru` — 1–3 строки; `examples` — 1–2, английский пример ≤ 12 слов.

## `topics`

```json
{ "slug": "food", "title_ru": "Еда", "description_ru": "Продукты, блюда, кафе и магазин",
  "icon": "🍎", "level": "A1", "sort_order": 1, "is_published": true,
  "words": ["apple#noun", "bread#noun", "eat#verb"] }
```

Тема содержит 30–400 слов и может охватывать несколько уровней ([ADR-0011](../adr/0011-content-10k.md)):
`level` темы — минимальный уровень её слов, слова идут по неубыванию уровня, внутри уровня — от частых к редким.
В приложении слова темы сгруппированы по уровням; урок берёт сначала слова уровня пользователя и ниже. Все ключи должны существовать (в БД или в том же наборе импорта).

## `grammar`

```json
{
  "section": "tenses",
  "slug": "present-simple",
  "title": "Present Simple",
  "level": "A1",
  "sort_order": 1,
  "is_comparison": false,
  "section_cheatsheet_md": "| Время | Формула | Пример |\n|---|---|---|\n...",
  "theory_md": "## Когда используем {#usage}\n...\n## Формула {#formula}\n...",
  "exercises": [
    { "key": "present-simple-01", "type": "choose_form", "prompt": "She ___ to work every day.",
      "options": ["go", "goes", "is going", "went"], "answers": ["goes"],
      "explanation": "С he/she/it в Present Simple к глаголу добавляется -s.", "rule_anchor": "formula" }
  ]
}
```

- `section` ∈ `basics, tenses, modals, nouns, pronouns, adjectives, prepositions, verb-patterns, passive,
  conditionals, reported-speech, clauses, word-formation, advanced, phrasal-verbs` (в этом порядке разделы
  показываются в приложении). `section_cheatsheet_md` указывается у первого урока раздела (`sort_order` = 1).
- Внутри раздела уроки идут по неубыванию уровня, урок-сравнение — после уроков, которые он сравнивает.
- Якоря правил задаются в заголовках теории как `{#anchor}`; `rule_anchor` упражнения должен совпадать с якорем.
- В уроке ≥ 10 упражнений (рекомендация методиста — ≥ 15, в попытку попадают 10 случайных).
  Сейчас: 25 уроков «Времён» и «Модальных» — по 16, остальные 175 — по 12 (4/3/3/2 по типам).

### Типы грамматических упражнений

| Тип | `prompt` | `options` | `answers` |
| --- | --- | --- | --- |
| `choose_form` | предложение с пропуском `___` | 3–4 варианта | 1 вариант из `options` |
| `word_order` | русский перевод (подсказка) | слова предложения в перемешанном порядке | правильное предложение, слова через пробел |
| `find_error` | предложение с одной ошибкой | слова предложения по порядку | слово с ошибкой (точно как в `options`) |
| `translate_choice` | русское предложение | 3–4 английских варианта | 1 вариант из `options` |

## `placement`

```json
{ "key": "pt-a2-004", "level": "A2", "type": "choose_form", "prompt": "I ___ this film yet.",
  "options": ["didn't see", "haven't seen", "don't see", "wasn't seeing"],
  "answers": ["haven't seen"], "explanation": "yet в отрицании — маркер Present Perfect." }
```

Пул ≥ 30 вопросов: ≥ 12 A1, ≥ 9 A2, ≥ 9 B1; тип `choose_form` или `translate_choice`.
