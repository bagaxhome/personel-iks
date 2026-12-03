import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { requestContext } from '../context/request-context';
import { ALLOW_TFA_PENDING, IS_PUBLIC } from './decorators';
import type { JwtPayload } from './auth-user';
import { UserAccessLoader } from './user-access.loader';

/** Global guard: Bearer access token doğrular, kullanıcıyı ve yetkilerini isteğe ekler. */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly loader: UserAccessLoader,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest();
    const header: string | undefined = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw new UnauthorizedException('Oturum açmanız gerekiyor');

    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(header.slice(7));
    } catch {
      throw new UnauthorizedException('Oturumunuzun süresi doldu');
    }

    if (payload.tfaPending && !this.reflector.getAllAndOverride<boolean>(ALLOW_TFA_PENDING, targets)) {
      throw new ForbiddenException({ message: 'Devam etmek için iki adımlı doğrulamayı etkinleştirin', code: 'TFA_SETUP_REQUIRED' });
    }

    const user = await this.loader.load(payload.sub, payload.sid);
    if (!user) throw new UnauthorizedException('Oturum geçersiz');
    req.user = user;
    const store = requestContext.getStore();
    if (store) store.userId = user.id;
    return true;
  }
}
