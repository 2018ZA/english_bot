import type { SourcesResponse } from '@english-bot/api-contract';

/** Источники контента и лицензии (ТЗ раздел 16) для экрана «Об источниках» (BE-07). */
export const CONTENT_SOURCES: SourcesResponse['items'] = [
  {
    name: 'CEFR-J Wordlist 1.5',
    what: 'Список слов A1–B2 с уровнями CEFR',
    license: 'Бесплатно для исследований и коммерческого использования при цитировании',
    citation: 'The CEFR-J Wordlist Version 1.5. Compiled by Yukio Tono, Tokyo University of Foreign Studies',
    url: 'https://www.cefr-j.org/download.html',
  },
  {
    name: 'Octanove C1/C2 Vocabulary Profile',
    what: 'Слова C1–C2 (этап 3)',
    license: 'CC BY-SA 4.0',
    citation: 'Octanove Vocabulary Profile C1/C2, Tono Laboratory, TUFS',
    url: 'https://creativecommons.org/licenses/by-sa/4.0/',
  },
  {
    name: 'Wiktionary (wiktextract / kaikki.org)',
    what: 'Транскрипция IPA, часть речи, переводы на русский',
    license: 'CC BY-SA и GFDL',
    citation: 'Wiktionary contributors. Data extracted with wiktextract (Tatu Ylonen), kaikki.org',
    url: 'https://kaikki.org/',
  },
  {
    name: 'Tatoeba',
    what: 'Примеры предложений на английском с переводом на русский',
    license: 'CC BY 2.0 FR (часть — CC0)',
    citation: 'Tatoeba Project, авторы предложений указаны в карточке примера',
    url: 'https://tatoeba.org/',
  },
  {
    name: 'Princeton WordNet',
    what: 'Синонимы, английские определения',
    license: 'WordNet License (свободная, BSD-подобная)',
    citation: 'Princeton University "About WordNet." WordNet. Princeton University. 2010',
    url: 'https://wordnet.princeton.edu/license-and-commercial-use',
  },
  {
    name: 'CMU Pronouncing Dictionary',
    what: 'Проверка произношения',
    license: 'BSD-подобная',
    citation: 'The CMU Pronouncing Dictionary, Carnegie Mellon University',
    url: 'http://www.speech.cs.cmu.edu/cgi-bin/cmudict',
  },
  {
    name: 'Облачный синтез речи (TTS)',
    what: 'Аудио слов и примеров',
    license: 'Условия провайдера синтеза речи',
    citation: null,
    url: null,
  },
  {
    name: 'English Bot methodology team',
    what: 'Объяснения грамматики, упражнения, стартовый тест, стартовый словарь и примеры',
    license: 'Собственный контент (in-house)',
    citation: null,
    url: null,
  },
];
