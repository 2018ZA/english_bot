# Источники контента

Происхождение данных в `content/` и лицензии. Атрибуция каждой записи хранится в её поле `source`,
список для пользователей — на экране «Об источниках» (`apps/api/src/modules/content/sources.ts`).
Подробности решения — [ADR-0011](../docs/adr/0011-content-10k.md).

| Данные | Источник | Лицензия |
| --- | --- | --- |
| Уровни A1–B2, часть речи | CEFR-J Wordlist 1.5, Tono Laboratory, TUFS | бесплатно при цитировании |
| Уровни C1–C2 | Octanove Vocabulary Profile C1/C2 1.0 | CC BY-SA 4.0 |
| IPA, переводы на русский | Wiktionary (английский и русский), выгрузки kaikki.org / wiktextract | CC BY-SA 4.0, GFDL |
| Порядок слов внутри уровня | wordfreq 3 (данные) | CC BY-SA 4.0 |
| Примеры (5 309) | Tatoeba, автор — в `source.author` | CC BY 2.0 FR, часть — CC0 |
| Примеры (4 846), уроки грамматики, темы, стартовый тест, 599 слов первой версии | команда методистов English Bot | собственный контент |

Закрытые словари (Oxford, Cambridge, Lingvo, Multitran, Reverso, Quizlet) не используются (ТЗ, раздел 16).
Princeton WordNet применялся только как внутренняя справка при вычитке и в контент не копировался.

## Входные файлы сборки (декабрь 2026)

| Файл | SHA-256 |
| --- | --- |
| `cefrj-vocabulary-profile-1.5.csv` | `b0dd3c635f1c9a4fdf1490c7e5b7c48e8bbe55b652ad0c9860a95f98e10ae498` |
| `octanove-vocabulary-profile-c1c2-1.0.csv` | `18c33a407f2f89f7b8de9671c6d45fe3ea0bce45e7d2d7dcaab48d73e0f7b380` |
| Tatoeba `eng_sentences_detailed.tsv.bz2` | `e6e5569bfd078aed816ad7670333e4241b59373014a39783a347d232e7b4d7f3` |
| Tatoeba `rus_sentences_detailed.tsv.bz2` | `181b90d39926bc991fb90c8cb616e09fb6f8d0157e5190d653752af0e59515e2` |
| Tatoeba `links.tar.bz2` | `e13d97e4a4f7ccf0bc02b3498f6e1b4e10889f3bec006e1b43d3c54f39de486e` |
| Tatoeba `sentences_CC0.tar.bz2` | `ae6e37fc11f0a3ca98905f83c610a7006fa4d3ba22f012fc72cabc190a411b9f` |
| Tatoeba `tags.tar.bz2` | `ceb81d5d592a568ea5937ef43f8cbbe88b1dd8977636ae63962434eaf915e146` |

Выгрузки Викисловаря обновляются kaikki.org постоянно и хранятся без фиксированной версии; сборка использовала
выгрузки от 14.12.2026.
