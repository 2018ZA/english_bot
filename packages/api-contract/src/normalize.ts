import { NICKNAME_MIN, NICKNAME_MAX, NICKNAME_PATTERN } from './constants';

/**
 * Нормализация ответа перед сравнением (BE-11): NFC, обрезка и схлопывание пробелов,
 * нижний регистр, все варианты апострофа → ASCII ' и (по рекомендации методиста)
 * удаление завершающих . ! ? — «I'm fine.» и «I’m fine» засчитываются одинаково.
 */
export function normalizeAnswer(value: string): string {
  return value
    .normalize('NFC')
    .replace(/[\u2018\u2019\u201A\u201B\u02BC\u02B9\u2032\u0060\u00B4\uFF07]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\s*[.!?…]+$/u, '')
    .trim()
    .toLowerCase();
}

/** Проверка формата псевдонима (без фильтра лексики и уникальности — они на сервере). */
export function isNicknameFormatValid(nickname: string): boolean {
  const length = [...nickname].length;
  return length >= NICKNAME_MIN && length <= NICKNAME_MAX && NICKNAME_PATTERN.test(nickname);
}
