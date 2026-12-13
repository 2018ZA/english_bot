import { Inject, Injectable } from '@nestjs/common';
import type { Role } from '@english-bot/api-contract';
import jwt from 'jsonwebtoken';
import { AppError, Errors } from '../../common/app-error';
import { APP_CONFIG, type AppConfig } from '../../config/config';

export const TOKEN_TTL_S = 3600;

export interface TokenClaims {
  sub: number;
  role: Role;
}

/** JWT HS256 на 1 час (BE-03). */
@Injectable()
export class TokenService {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  issue(claims: TokenClaims, now = new Date()): { token: string; expiresAt: Date } {
    const iat = Math.floor(now.getTime() / 1000);
    const token = jwt.sign(
      { sub: String(claims.sub), role: claims.role, iat, exp: iat + TOKEN_TTL_S },
      this.config.JWT_SECRET,
      {
        algorithm: 'HS256',
      },
    );
    return { token, expiresAt: new Date((iat + TOKEN_TTL_S) * 1000) };
  }

  verify(token: string): TokenClaims {
    try {
      const payload = jwt.verify(token, this.config.JWT_SECRET, { algorithms: ['HS256'] });
      if (typeof payload === 'string' || !payload.sub || !/^\d+$/.test(payload.sub))
        throw Errors.unauthorized();
      return { sub: Number(payload.sub), role: payload['role'] as Role };
    } catch (error) {
      if (error instanceof jwt.TokenExpiredError)
        throw new AppError('TOKEN_EXPIRED', 'Срок действия токена истёк');
      if (error instanceof AppError) throw error;
      throw Errors.unauthorized('Неверный токен');
    }
  }
}
