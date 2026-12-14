import { MAX_EXAMPLE_WORDS, countWords } from '@english-bot/content-schema';

export const TATOEBA_CC_BY = 'CC BY 2.0 FR';
export const TATOEBA_CC0 = 'CC0 1.0';
export const ALLOWED_LICENSES = new Set([TATOEBA_CC_BY, TATOEBA_CC0]);

/** Теги Tatoeba, означающие «предложение под вопросом»: такие не берём. */
const BAD_TAG = /^@(change|check|delete|needs native check|needs native review)/i;
/** Тег, которым сообщество помечает проверенные предложения. */
const OK_TAG = 'OK';

export interface Sentence {
  id: number;
  text: string;
  /** Пользователь Tatoeba. null — «осиротевшее» предложение без автора. */
  author: string | null;
  license: string;
  verified: boolean;
}

export interface TatoebaPair {
  en: Sentence;
  ru: Sentence;
}

export interface TatoebaCorpus {
  pairs: TatoebaPair[];
  /** Пары, отброшенные из-за лицензии или отсутствия автора для атрибуции. */
  licenseFilteredOut: number;
}

export interface TatoebaInput {
  /** Строки `sentences_detailed.csv`: id, lang, text, username, date_added, date_modified. */
  sentences: AsyncIterable<string> | Iterable<string>;
  /** Строки `links.csv`: sentence_id, translation_id. */
  links: AsyncIterable<string> | Iterable<string>;
  /** Строки `sentences_CC0.csv` (необязательно): id, lang, text, date_modified. */
  cc0?: AsyncIterable<string> | Iterable<string>;
  /** Строки `tags.csv` (необязательно): sentence_id, tag_name. */
  tags?: AsyncIterable<string> | Iterable<string>;
}

function cell(value: string | undefined): string | null {
  return value === undefined || value === '' || value === '\\N' ? null : value;
}

/**
 * Загружает пары EN–RU. Английские предложения длиннее MAX_EXAMPLE_WORDS отбрасываются
 * сразу, чтобы не держать в памяти весь корпус. Лицензия — CC0 по списку `sentences_CC0`,
 * иначе CC BY 2.0 FR (лицензия корпуса по умолчанию).
 */
export async function loadTatoeba(input: TatoebaInput): Promise<TatoebaCorpus> {
  const cc0 = new Set<number>();
  for await (const line of input.cc0 ?? []) {
    const id = Number(line.split('\t', 1)[0]);
    if (Number.isInteger(id)) cc0.add(id);
  }

  const bad = new Set<number>();
  const ok = new Set<number>();
  for await (const line of input.tags ?? []) {
    const [idRaw, tag] = line.split('\t');
    const id = Number(idRaw);
    if (!Number.isInteger(id) || !tag) continue;
    if (BAD_TAG.test(tag)) bad.add(id);
    else if (tag === OK_TAG) ok.add(id);
  }

  const en = new Map<number, Sentence>();
  const ru = new Map<number, Sentence>();
  for await (const line of input.sentences) {
    const [idRaw, lang, text, user] = line.split('\t');
    if (lang !== 'eng' && lang !== 'rus') continue;
    const id = Number(idRaw);
    if (!Number.isInteger(id) || !text || bad.has(id)) continue;
    if (lang === 'eng' && countWords(text) > MAX_EXAMPLE_WORDS) continue;
    const sentence: Sentence = {
      id,
      text: text.trim(),
      author: cell(user),
      license: cc0.has(id) ? TATOEBA_CC0 : TATOEBA_CC_BY,
      verified: ok.has(id),
    };
    (lang === 'eng' ? en : ru).set(id, sentence);
  }

  const pairs: TatoebaPair[] = [];
  let licenseFilteredOut = 0;
  for await (const line of input.links) {
    const [a, b] = line.split('\t').map(Number);
    const enSentence = en.get(a as number);
    const ruSentence = ru.get(b as number);
    if (!enSentence || !ruSentence) continue;
    if (!isUsable(enSentence) || !isUsable(ruSentence)) {
      licenseFilteredOut++;
      continue;
    }
    pairs.push({ en: enSentence, ru: ruSentence });
  }
  return { pairs, licenseFilteredOut };
}

/** CC BY требует указать автора: предложения без автора берём только под CC0. */
export function isUsable(s: Sentence): boolean {
  if (!ALLOWED_LICENSES.has(s.license)) return false;
  return s.license === TATOEBA_CC0 || s.author !== null;
}

export function sentenceUrl(id: number): string {
  return `https://tatoeba.org/sentences/show/${id}`;
}
