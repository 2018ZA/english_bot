/**
 * Точка входа для фронтендов: константы и чистые функции без zod, плюс все типы контракта.
 * Схемы zod нужны только серверу; так они не попадают в бандл Mini App и админки.
 */
export * from './constants';
export { normalizeAnswer, isNicknameFormatValid } from './normalize';
export type * from './index';
