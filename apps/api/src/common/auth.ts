import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Role } from '@english-bot/api-contract';
import { eq } from 'drizzle-orm';
import type { Request } from 'express';
import { users } from '../db/schema';
import { DB, type Db } from '../infra/database';
import { requestContext } from '../infra/request-context';
import { TokenService } from '../modules/auth/token.service';
import { AppError, Errors } from './app-error';

export interface AuthUser {
  id: number;
  role: Role;
  timezone: string;
}

export type AuthedRequest = Request & { user?: AuthUser };

const PUBLIC_KEY = 'auth:public';
const ROLES_KEY = 'auth:roles';

/** Маршрут без JWT (health, /auth, webhook, вход в админку). */
export const Public = () => SetMetadata(PUBLIC_KEY, true);
/** Маршрут только для указанных ролей (ADM-01). */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  const user = ctx.switchToHttp().getRequest<AuthedRequest>().user;
  if (!user) throw Errors.unauthorized();
  return user;
});

/**
 * Глобальный guard (BE-03): Bearer JWT → пользователь. Удалённый пользователь — 401,
 * заблокированный — 403 USER_BLOCKED. Роль берётся из БД (актуальна сразу после смены).
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    @Inject(DB) private readonly db: Db,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, targets)) return true;

    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const header = req.headers.authorization ?? '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) throw Errors.unauthorized();
    const claims = this.tokens.verify(token);

    const [row] = await this.db
      .select({
        id: users.id,
        role: users.role,
        timezone: users.timezone,
        isBlocked: users.isBlocked,
        deletedAt: users.deletedAt,
      })
      .from(users)
      .where(eq(users.id, claims.sub))
      .limit(1);
    if (!row || row.deletedAt) throw Errors.unauthorized('Пользователь не найден');
    if (row.isBlocked) throw new AppError('USER_BLOCKED', 'Аккаунт заблокирован');

    req.user = { id: row.id, role: row.role as Role, timezone: row.timezone };
    const store = requestContext.getStore();
    if (store) store.userId = row.id;

    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, targets);
    if (roles && !roles.includes(req.user.role)) throw Errors.forbidden();
    return true;
  }
}
