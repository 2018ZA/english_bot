import { isNicknameFormatValid } from '@english-bot/api-contract';
import { type Rng, defaultRng, randomInt } from './rng';

/** 50 животных для автопсевдонима «Животное-NNNN» (BE-03). */
export const ANIMALS = [
  'Сова',
  'Лиса',
  'Ёж',
  'Енот',
  'Панда',
  'Тигр',
  'Волк',
  'Медведь',
  'Заяц',
  'Белка',
  'Кит',
  'Дельфин',
  'Пингвин',
  'Коала',
  'Лев',
  'Рысь',
  'Барсук',
  'Бобр',
  'Олень',
  'Лось',
  'Сокол',
  'Орёл',
  'Ястреб',
  'Чайка',
  'Аист',
  'Цапля',
  'Фламинго',
  'Попугай',
  'Тукан',
  'Колибри',
  'Кенгуру',
  'Жираф',
  'Зебра',
  'Слон',
  'Носорог',
  'Бегемот',
  'Верблюд',
  'Лама',
  'Альпака',
  'Ленивец',
  'Выдра',
  'Тюлень',
  'Морж',
  'Краб',
  'Осьминог',
  'Черепаха',
  'Хамелеон',
  'Ящерица',
  'Нерпа',
  'Хомяк',
];

export function generateNickname(rng: Rng = defaultRng): string {
  const animal = ANIMALS[randomInt(0, ANIMALS.length - 1, rng)] as string;
  return `${animal}-${String(randomInt(0, 9999, rng)).padStart(4, '0')}`;
}

export function generateAvatarSeed(rng: Rng = defaultRng): string {
  return Array.from({ length: 6 }, () => randomInt(0, 15, rng).toString(16)).join('');
}

/**
 * Корни нецензурной лексики RU + EN (FR-R3). Проверка по вхождению после нормализации:
 * нижний регистр, ё→е, латинские двойники кириллицы, удаление разделителей.
 */
export const PROFANITY_ROOTS = [
  'хуй',
  'хуе',
  'хуи',
  'хуя',
  'пизд',
  'ебат',
  'ебан',
  'ебал',
  'ебло',
  'ебуч',
  'бляд',
  'блят',
  'сука',
  'суки',
  'мудак',
  'мудил',
  'пидор',
  'пидар',
  'гандон',
  'шлюх',
  'залуп',
  'мандавош',
  'fuck',
  'shit',
  'cunt',
  'bitch',
  'whore',
  'nigger',
  'nigga',
  'faggot',
  'dick',
  'pussy',
  'asshole',
];

const LOOKALIKES: Record<string, string> = {
  a: 'а',
  b: 'в',
  c: 'с',
  e: 'е',
  h: 'н',
  k: 'к',
  m: 'м',
  o: 'о',
  p: 'р',
  t: 'т',
  x: 'х',
  y: 'у',
  '0': 'о',
  '3': 'з',
  '@': 'а',
};

function normalizeForProfanity(text: string): { latin: string; cyrillic: string } {
  const base = text
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[\s_\-.]+/g, '');
  const cyrillic = [...base].map((ch) => LOOKALIKES[ch] ?? ch).join('');
  return { latin: base, cyrillic };
}

export function containsProfanity(
  text: string,
  roots: readonly string[] = PROFANITY_ROOTS,
): boolean {
  const { latin, cyrillic } = normalizeForProfanity(text);
  return roots.some((root) => {
    const r = root.replace(/ё/g, 'е');
    return latin.includes(r) || cyrillic.includes(r);
  });
}

export type NicknameCheck = 'ok' | 'invalid' | 'profanity';

/** Формат → фильтр лексики (уникальность проверяется в БД). */
export function checkNickname(nickname: string): NicknameCheck {
  if (!isNicknameFormatValid(nickname)) return 'invalid';
  if (containsProfanity(nickname)) return 'profanity';
  return 'ok';
}
