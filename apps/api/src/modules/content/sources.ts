import type { SourcesResponse } from '@english-bot/api-contract';

/** Источники контента и лицензии (ТЗ раздел 16) для экрана «Об источниках» (BE-07). */
export const CONTENT_SOURCES: SourcesResponse['items'] = [
  {
    name: 'CEFR-J Wordlist 1.5',
    what: 'Уровни слов A1–B2 и часть речи',
    license: 'Бесплатно для исследований и коммерческого использования при цитировании',
    citation: 'The CEFR-J Wordlist Version 1.5. Compiled by Yukio Tono, Tokyo University of Foreign Studies',
    url: 'https://www.cefr-j.org/download.html',
  },
  {
    name: 'Octanove C1/C2 Vocabulary Profile',
    what: 'Уровни слов C1–C2',
    license: 'CC BY-SA 4.0',
    citation: 'Octanove Vocabulary Profile C1/C2 1.0, Octanove Labs (openlanguageprofiles/olp-en-cefrj)',
    url: 'https://github.com/openlanguageprofiles/olp-en-cefrj',
  },
  {
    name: 'wordfreq',
    what: 'Частотность слов: порядок слов внутри уровня',
    license: 'Данные — CC BY-SA 4.0, код — Apache 2.0',
    citation: 'Robyn Speer. wordfreq v3 (Zenodo, 2022)',
    url: 'https://github.com/rspeer/wordfreq',
  },
  {
    name: 'Wiktionary (wiktextract / kaikki.org)',
    what: 'Транскрипция IPA, часть речи, переводы на русский (английский и русский Викисловарь)',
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
