import { describe, expect, it } from 'vitest';
import { signInitData, verifyInitData } from '../../src/domain/init-data';
import { signLoginWidget, verifyLoginWidget } from '../../src/domain/login-widget';

const TOKEN = '123456:TEST-token';
const now = new Date('2026-12-13T12:00:00Z');
const authDate = String(Math.floor(now.getTime() / 1000) - 60);
const fields = {
  query_id: 'AAE1',
  user: JSON.stringify({ id: 777, first_name: 'Ivan', username: 'ivan', language_code: 'ru' }),
  auth_date: authDate,
  start_param: 'ref_ed_dec12x',
};

describe('verifyInitData (BE-03, ТЗ 7.2)', () => {
  it('валидная подпись: только id и start_param', () => {
    const r = verifyInitData(signInitData(fields, TOKEN), TOKEN, now);
    expect(r).toEqual({
      ok: true,
      data: { telegramId: 777, authDate: Number(authDate), startParam: 'ref_ed_dec12x' },
    });
  });

  it('изменённый параметр → invalid', () => {
    const raw = signInitData(fields, TOKEN).replace('ref_ed_dec12x', 'ref_hacked123');
    expect(verifyInitData(raw, TOKEN, now)).toEqual({ ok: false, reason: 'invalid' });
  });

  it('чужой токен бота → invalid', () => {
    expect(verifyInitData(signInitData(fields, 'other:token'), TOKEN, now)).toMatchObject({
      reason: 'invalid',
    });
  });

  it('auth_date 24 ч + 1 с → expired; ровно 24 ч — допустимо', () => {
    const at = (s: number) =>
      signInitData({ ...fields, auth_date: String(Math.floor(now.getTime() / 1000) - s) }, TOKEN);
    expect(verifyInitData(at(86401), TOKEN, now)).toMatchObject({ reason: 'expired' });
    expect(verifyInitData(at(86400), TOKEN, now).ok).toBe(true);
  });

  it('пустой или битый hash, пустая строка, без user', () => {
    expect(verifyInitData('', TOKEN, now).ok).toBe(false);
    expect(verifyInitData('auth_date=1&hash=', TOKEN, now).ok).toBe(false);
    expect(verifyInitData('auth_date=1&hash=zz', TOKEN, now).ok).toBe(false);
    const noUser = signInitData({ auth_date: authDate }, TOKEN);
    expect(verifyInitData(noUser, TOKEN, now)).toMatchObject({ reason: 'invalid' });
    const badUser = signInitData({ auth_date: authDate, user: '{oops' }, TOKEN);
    expect(verifyInitData(badUser, TOKEN, now)).toMatchObject({ reason: 'invalid' });
    const badDate = signInitData({ ...fields, auth_date: 'abc' }, TOKEN);
    expect(verifyInitData(badDate, TOKEN, now)).toMatchObject({ reason: 'invalid' });
    expect(verifyInitData('x'.repeat(9000), TOKEN, now).ok).toBe(false);
  });

  it('без start_param → null', () => {
    const { start_param: _s, ...rest } = fields;
    const r = verifyInitData(signInitData(rest, TOKEN), TOKEN, now);
    expect(r.ok && r.data.startParam).toBeNull();
  });
});

describe('verifyLoginWidget (ADM-01)', () => {
  const data = { id: 777, first_name: 'Ivan', auth_date: Number(authDate) };
  it('валидная подпись', () => {
    expect(verifyLoginWidget(signLoginWidget(data, TOKEN), TOKEN, now)).toEqual({
      ok: true,
      telegramId: 777,
    });
  });
  it('изменённое поле → invalid, старая дата → expired', () => {
    const signed = signLoginWidget(data, TOKEN);
    expect(verifyLoginWidget({ ...signed, first_name: 'Petr' }, TOKEN, now)).toMatchObject({
      reason: 'invalid',
    });
    const old = signLoginWidget({ ...data, auth_date: Number(authDate) - 90000 }, TOKEN);
    expect(verifyLoginWidget(old, TOKEN, now)).toMatchObject({ reason: 'expired' });
    expect(verifyLoginWidget({ id: 1 }, TOKEN, now).ok).toBe(false);
    const badDate = signLoginWidget({ id: 1, auth_date: 'x' } as never, TOKEN);
    expect(verifyLoginWidget(badDate, TOKEN, now).ok).toBe(false);
  });
});
