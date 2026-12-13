import { REFERRAL_CODE_PATTERN } from '@english-bot/api-contract';

export type AcquisitionSource = 'organic' | 'referral' | 'organic_inactive_link';

/** Извлекает код из start_param формата ref_<code> (BE-04); иначе null. */
export function parseReferralCode(startParam: string | null | undefined): string | null {
  if (!startParam?.startsWith('ref_')) return null;
  const code = startParam.slice(4);
  return REFERRAL_CODE_PATTERN.test(code) ? code : null;
}

export interface LinkState {
  id: number;
  status: 'active' | 'paused' | 'archived';
  expiresAt: Date | null;
}

export function isLinkActive(link: LinkState, now: Date): boolean {
  return link.status === 'active' && (link.expiresAt === null || link.expiresAt > now);
}

export interface AttributionDecision {
  /** Писать ли событие открытия по ссылке. */
  recordOpen: boolean;
  /** Писать ли регистрацию по ссылке (только новый пользователь и активная ссылка). */
  recordSignup: boolean;
  /** Для нового пользователя — источник и ссылка; для существующего — null (не меняются). */
  assign: { source: AcquisitionSource; referralLinkId: number | null } | null;
}

/** Модель first touch (BE-04, ТЗ 7.3). */
export function decideAttribution(
  isNew: boolean,
  link: LinkState | null,
  now: Date,
): AttributionDecision {
  if (!isNew) return { recordOpen: link !== null, recordSignup: false, assign: null };
  if (!link)
    return {
      recordOpen: false,
      recordSignup: false,
      assign: { source: 'organic', referralLinkId: null },
    };
  if (isLinkActive(link, now)) {
    return {
      recordOpen: true,
      recordSignup: true,
      assign: { source: 'referral', referralLinkId: link.id },
    };
  }
  return {
    recordOpen: true,
    recordSignup: false,
    assign: { source: 'organic_inactive_link', referralLinkId: null },
  };
}
