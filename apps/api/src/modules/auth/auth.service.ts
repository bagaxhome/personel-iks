import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { TWO_FACTOR_REQUIRED_ROLES, type LoginInput } from '@iks/shared';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { authenticator } from 'otplib';
import * as QRCode from 'qrcode';
import type { Env } from '../../config/env';
import { CryptoService } from '../../common/crypto/crypto.service';
import { requestContext } from '../../common/context/request-context';
import { UserAccessLoader } from '../../common/auth/user-access.loader';
import { PrismaService } from '../../prisma/prisma.service';
import { burnPasswordCheck, hashPassword, verifyPassword } from './password';

authenticator.options = { window: 1 };

const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');

export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
  twoFactorSetupRequired: boolean;
}

export interface ClientInfo {
  ip?: string;
  userAgent?: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Env, true>,
    private readonly crypto: CryptoService,
    private readonly access: UserAccessLoader,
  ) {}

  private get maxAttempts() {
    return this.config.get('LOGIN_MAX_ATTEMPTS', { infer: true });
  }

  async login(input: LoginInput, client: ClientInfo): Promise<IssuedTokens> {
    const user = await this.prisma.db.user.findFirst({
      where: { email: input.email },
      include: { roles: { include: { role: true } } },
    });
    const fail = async (reason: string, userId?: string) => {
      await this.prisma.raw.loginAttempt.create({ data: { email: input.email, userId, ip: client.ip, userAgent: client.userAgent, success: false, reason } });
      await this.prisma.audit('LOGIN_FAILED', 'User', userId ?? null, { after: { email: input.email, reason }, userId });
    };

    if (!user) {
      await burnPasswordCheck(input.password);
      await fail('UNKNOWN_USER');
      throw new UnauthorizedException('E-posta veya şifre hatalı');
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      await fail('LOCKED', user.id);
      throw new ForbiddenException({ message: 'Çok fazla başarısız deneme nedeniyle hesabınız geçici olarak kilitlendi. Daha sonra tekrar deneyin.', code: 'ACCOUNT_LOCKED', lockedUntil: user.lockedUntil });
    }
    if (!user.isActive) {
      await fail('INACTIVE', user.id);
      throw new UnauthorizedException('E-posta veya şifre hatalı');
    }

    const passwordOk = await verifyPassword(user.passwordHash, input.password);
    if (!passwordOk) {
      await this.registerFailure(user.id, user.failedLoginCount);
      await fail('BAD_PASSWORD', user.id);
      throw new UnauthorizedException('E-posta veya şifre hatalı');
    }

    if (user.totpEnabled) {
      if (!input.totpCode) throw new UnauthorizedException({ message: 'Doğrulama kodunu girin', code: 'TOTP_REQUIRED' });
      const secret = this.crypto.decrypt(user.totpSecretEnc!);
      if (!authenticator.check(input.totpCode, secret)) {
        await this.registerFailure(user.id, user.failedLoginCount);
        await fail('BAD_TOTP', user.id);
        throw new UnauthorizedException({ message: 'Doğrulama kodu hatalı', code: 'TOTP_INVALID' });
      }
    }

    await this.prisma.raw.user.update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() } });
    await this.prisma.raw.loginAttempt.create({ data: { email: input.email, userId: user.id, ip: client.ip, userAgent: client.userAgent, success: true } });
    await this.prisma.audit('LOGIN', 'User', user.id, { userId: user.id });

    const requires2fa =
      this.config.get('TWO_FACTOR_ENFORCED', { infer: true }) &&
      !user.totpEnabled &&
      user.roles.some((r) => (TWO_FACTOR_REQUIRED_ROLES as string[]).includes(r.role.code));

    return (await this.issue(user.id, randomUUID(), client, requires2fa)).tokens;
  }

  private async registerFailure(userId: string, current: number) {
    const count = current + 1;
    const lock = count >= this.maxAttempts;
    await this.prisma.raw.user.update({
      where: { id: userId },
      data: {
        failedLoginCount: lock ? 0 : count,
        lockedUntil: lock ? new Date(Date.now() + this.config.get('LOGIN_LOCK_MINUTES', { infer: true }) * 60_000) : undefined,
      },
    });
    if (lock) await this.prisma.audit('ACCOUNT_LOCKED', 'User', userId, { userId });
  }

  private async issue(
    userId: string,
    familyId: string,
    client: ClientInfo,
    tfaPending: boolean,
    familyExpiresAt?: Date,
  ): Promise<{ tokens: IssuedTokens; rowId: string }> {
    const refreshToken = randomBytes(48).toString('base64url');
    const refreshExpiresAt =
      familyExpiresAt ?? new Date(Date.now() + this.config.get('REFRESH_TOKEN_TTL_DAYS', { infer: true }) * 86_400_000);
    const row = await this.prisma.raw.refreshToken.create({
      data: { userId, familyId, tokenHash: sha256(refreshToken), expiresAt: refreshExpiresAt, ip: client.ip, userAgent: client.userAgent },
    });
    const accessToken = await this.jwt.signAsync({ sub: userId, sid: familyId, ...(tfaPending ? { tfaPending: true } : {}) });
    return { tokens: { accessToken, refreshToken, refreshExpiresAt, twoFactorSetupRequired: tfaPending }, rowId: row.id };
  }

  /**
   * Refresh token rotasyonu. Kullanılmış (iptal edilmiş) bir token tekrar gelirse token çalınmış kabul edilir
   * ve tüm aile (oturum) iptal edilir. Oturum, son yenilemeden bu yana SESSION_IDLE_TIMEOUT_MINUTES geçtiyse sona erer.
   */
  async refresh(refreshToken: string | undefined, client: ClientInfo): Promise<IssuedTokens> {
    if (!refreshToken) throw new UnauthorizedException('Oturum bulunamadı');
    const row = await this.prisma.raw.refreshToken.findUnique({ where: { tokenHash: sha256(refreshToken) } });
    if (!row) throw new UnauthorizedException('Oturum bulunamadı');

    if (row.revokedAt) {
      await this.revokeFamily(row.familyId);
      await this.prisma.audit('REFRESH_TOKEN_REUSE', 'User', row.userId, { userId: row.userId });
      throw new UnauthorizedException('Oturum güvenlik nedeniyle sonlandırıldı');
    }
    const idleMs = this.config.get('SESSION_IDLE_TIMEOUT_MINUTES', { infer: true }) * 60_000;
    if (row.expiresAt < new Date() || Date.now() - row.createdAt.getTime() > idleMs) {
      await this.revokeFamily(row.familyId);
      throw new UnauthorizedException('Oturumunuzun süresi doldu');
    }

    const user = await this.prisma.db.user.findFirst({ where: { id: row.userId, isActive: true }, include: { roles: { include: { role: true } } } });
    if (!user) {
      await this.revokeFamily(row.familyId);
      throw new UnauthorizedException('Oturum geçersiz');
    }

    const requires2fa =
      this.config.get('TWO_FACTOR_ENFORCED', { infer: true }) &&
      !user.totpEnabled &&
      user.roles.some((r) => (TWO_FACTOR_REQUIRED_ROLES as string[]).includes(r.role.code));
    const issued = await this.issue(row.userId, row.familyId, client, requires2fa, row.expiresAt);
    const updated = await this.prisma.raw.refreshToken.updateMany({
      where: { id: row.id, revokedAt: null },
      data: { revokedAt: new Date(), replacedById: issued.rowId },
    });
    if (updated.count === 0) {
      // Eşzamanlı ikinci kullanım: yeniden kullanım olarak değerlendir
      await this.revokeFamily(row.familyId);
      throw new UnauthorizedException('Oturum güvenlik nedeniyle sonlandırıldı');
    }
    return issued.tokens;
  }

  async logout(refreshToken: string | undefined, sessionId?: string) {
    if (sessionId) await this.revokeFamily(sessionId);
    else if (refreshToken) {
      const row = await this.prisma.raw.refreshToken.findUnique({ where: { tokenHash: sha256(refreshToken) } });
      if (row) await this.revokeFamily(row.familyId);
    }
    await this.prisma.audit('LOGOUT', 'User', requestContext.getStore()?.userId ?? null);
  }

  async revokeFamily(familyId: string) {
    await this.prisma.raw.refreshToken.updateMany({ where: { familyId, revokedAt: null }, data: { revokedAt: new Date() } });
    this.access.invalidate();
  }

  async revokeAllForUser(userId: string) {
    await this.prisma.raw.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
    this.access.invalidate(userId);
  }

  async me(userId: string, sessionId: string) {
    const user = await this.access.load(userId, sessionId);
    const row = await this.prisma.db.user.findFirstOrThrow({
      where: { id: userId },
      select: {
        totpEnabled: true,
        mustChangePassword: true,
        locale: true,
        employee: { select: { id: true, firstName: true, lastName: true, employeeNo: true, photoKey: true } },
      },
    });
    return { ...user!.toJSON(), ...row };
  }

  // ---------- 2FA ----------
  async setupTotp(userId: string) {
    const user = await this.prisma.db.user.findFirstOrThrow({ where: { id: userId } });
    if (user.totpEnabled) throw new ForbiddenException('İki adımlı doğrulama zaten etkin');
    const secret = authenticator.generateSecret();
    await this.prisma.raw.user.update({ where: { id: userId }, data: { totpSecretEnc: this.crypto.encrypt(secret) } });
    const otpauthUrl = authenticator.keyuri(user.email, this.config.get('TOTP_ISSUER', { infer: true }), secret);
    return { secret, otpauthUrl, qrDataUrl: await QRCode.toDataURL(otpauthUrl) };
  }

  async enableTotp(userId: string, code: string, client: ClientInfo, currentSessionId: string) {
    const user = await this.prisma.db.user.findFirstOrThrow({ where: { id: userId } });
    if (!user.totpSecretEnc) throw new ForbiddenException('Önce kurulum adımını başlatın');
    if (!authenticator.check(code, this.crypto.decrypt(user.totpSecretEnc))) {
      throw new UnauthorizedException({ message: 'Doğrulama kodu hatalı', code: 'TOTP_INVALID' });
    }
    await this.prisma.db.user.update({ where: { id: userId }, data: { totpEnabled: true } });
    // tfaPending içeren eski oturumu kapat, temiz bir oturum aç
    await this.revokeFamily(currentSessionId);
    return (await this.issue(userId, randomUUID(), client, false)).tokens;
  }

  async disableTotp(userId: string, password: string, code: string) {
    const user = await this.prisma.db.user.findFirstOrThrow({ where: { id: userId } });
    if (!user.totpEnabled || !user.totpSecretEnc) throw new ForbiddenException('İki adımlı doğrulama etkin değil');
    const ok = (await verifyPassword(user.passwordHash, password)) && authenticator.check(code, this.crypto.decrypt(user.totpSecretEnc));
    if (!ok) throw new UnauthorizedException('Şifre veya doğrulama kodu hatalı');
    await this.prisma.db.user.update({ where: { id: userId }, data: { totpEnabled: false, totpSecretEnc: null } });
  }

  async changePassword(userId: string, current: string, next: string) {
    const user = await this.prisma.db.user.findFirstOrThrow({ where: { id: userId } });
    if (!(await verifyPassword(user.passwordHash, current))) throw new UnauthorizedException('Mevcut şifre hatalı');
    if (await verifyPassword(user.passwordHash, next)) throw new ForbiddenException('Yeni şifre eskisiyle aynı olamaz');
    await this.prisma.db.user.update({
      where: { id: userId },
      data: { passwordHash: await hashPassword(next), mustChangePassword: false, passwordChangedAt: new Date() },
    });
  }
}
