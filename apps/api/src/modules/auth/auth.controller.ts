import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { changePasswordSchema, loginSchema, type LoginInput } from '@iks/shared';
import type { Request, Response } from 'express';
import { z } from 'zod';
import type { Env } from '../../config/env';
import { AllowTwoFactorPending, CurrentUser, Public } from '../../common/auth/decorators';
import type { AuthUser } from '../../common/auth/auth-user';
import { ZodPipe } from '../../common/http/zod.pipe';
import { ApiZodBody } from '../../common/http/swagger';
import { AuthService, IssuedTokens } from './auth.service';

export const REFRESH_COOKIE = 'iks_rt';
const codeSchema = z.object({ code: z.string().regex(/^\d{6}$/, '6 haneli kod girin') });
const disableSchema = codeSchema.extend({ password: z.string().min(1) });

@ApiTags('Kimlik doğrulama')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  private client(req: Request) {
    return { ip: req.ip, userAgent: req.headers['user-agent']?.slice(0, 300) };
  }

  /** Refresh token httpOnly çerezde taşınır; access token yanıt gövdesinde döner (istemci bellekte tutar). */
  private respond(res: Response, t: IssuedTokens) {
    res.cookie(REFRESH_COOKIE, t.refreshToken, {
      httpOnly: true,
      secure: this.config.get('COOKIE_SECURE', { infer: true }),
      sameSite: 'strict',
      path: '/api/auth',
      expires: t.refreshExpiresAt,
    });
    return { accessToken: t.accessToken, twoFactorSetupRequired: t.twoFactorSetupRequired };
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Giriş (e-posta + şifre, 2FA etkinse totpCode)' })
  @ApiZodBody(loginSchema, { email: 'ik.yonetici@ornek.com.tr', password: 'Demo12345!' })
  async login(@Body(new ZodPipe(loginSchema)) body: LoginInput, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.respond(res, await this.auth.login(body, this.client(req)));
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({ summary: 'Access token yenile (refresh çerezi ile, rotasyonlu)' })
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.respond(res, await this.auth.refresh(req.cookies?.[REFRESH_COOKIE], this.client(req)));
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  @ApiOperation({ summary: 'Oturumu kapat' })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(req.cookies?.[REFRESH_COOKIE]);
    res.clearCookie(REFRESH_COOKIE, { path: '/api/auth' });
  }

  @ApiBearerAuth()
  @AllowTwoFactorPending()
  @Get('me')
  @ApiOperation({ summary: 'Oturumdaki kullanıcı, rolleri ve yetkileri' })
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id, user.sessionId);
  }

  @ApiBearerAuth()
  @AllowTwoFactorPending()
  @Post('2fa/setup')
  @ApiOperation({ summary: 'TOTP kurulumu başlat (QR kod döner)' })
  setup2fa(@CurrentUser() user: AuthUser) {
    return this.auth.setupTotp(user.id);
  }

  @ApiBearerAuth()
  @AllowTwoFactorPending()
  @Post('2fa/enable')
  @HttpCode(200)
  @ApiOperation({ summary: 'TOTP etkinleştir (uygulamadaki kod ile)' })
  async enable2fa(@CurrentUser() user: AuthUser, @Body(new ZodPipe(codeSchema)) body: { code: string }, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.respond(res, await this.auth.enableTotp(user.id, body.code, this.client(req), user.sessionId));
  }

  @ApiBearerAuth()
  @Post('2fa/disable')
  @HttpCode(204)
  @ApiOperation({ summary: 'TOTP devre dışı bırak (şifre + kod)' })
  async disable2fa(@CurrentUser() user: AuthUser, @Body(new ZodPipe(disableSchema)) body: z.infer<typeof disableSchema>) {
    await this.auth.disableTotp(user.id, body.password, body.code);
  }

  @ApiBearerAuth()
  @AllowTwoFactorPending()
  @Post('change-password')
  @HttpCode(204)
  @ApiOperation({ summary: 'Şifre değiştir' })
  async changePassword(@CurrentUser() user: AuthUser, @Body(new ZodPipe(changePasswordSchema)) body: z.infer<typeof changePasswordSchema>) {
    await this.auth.changePassword(user.id, body.currentPassword, body.newPassword);
  }
}
