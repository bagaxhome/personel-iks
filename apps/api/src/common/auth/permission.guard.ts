import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { PermissionCode } from '@iks/shared';
import { REQUIRED_PERMISSIONS } from './decorators';
import type { AuthUser } from './auth-user';

/** @RequirePermission ile işaretli uç noktalarda yetki kontrolü (kapsam kontrolü servis katmanında). */
@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const codes = this.reflector.getAllAndOverride<PermissionCode[]>(REQUIRED_PERMISSIONS, [ctx.getHandler(), ctx.getClass()]);
    if (!codes?.length) return true;
    const user: AuthUser | undefined = ctx.switchToHttp().getRequest().user;
    if (!user) return false;
    const missing = codes.filter((c) => !user.can(c));
    if (missing.length) throw new ForbiddenException(`Bu işlem için yetkiniz yok (${missing.join(', ')})`);
    return true;
  }
}
