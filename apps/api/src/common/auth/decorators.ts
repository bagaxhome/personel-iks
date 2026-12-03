import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { PermissionCode } from '@iks/shared';
import type { AuthUser } from './auth-user';

export const IS_PUBLIC = 'isPublic';
/** Kimlik doğrulama gerektirmeyen uç nokta. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const ALLOW_TFA_PENDING = 'allowTfaPending';
/** 2FA kurulumu zorunlu ama henüz yapılmamış kullanıcıların erişebileceği uç nokta. */
export const AllowTwoFactorPending = () => SetMetadata(ALLOW_TFA_PENDING, true);

export const REQUIRED_PERMISSIONS = 'requiredPermissions';
/** Uç nokta için gereken yetki(ler). Birden fazla verilirse hepsi gerekir. */
export const RequirePermission = (...codes: PermissionCode[]) => SetMetadata(REQUIRED_PERMISSIONS, codes);

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest().user;
});
