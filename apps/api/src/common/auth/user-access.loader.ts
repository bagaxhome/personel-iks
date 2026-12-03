import { Injectable } from '@nestjs/common';
import type { PermissionScope } from '@iks/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser, mergeGrants } from './auth-user';

/**
 * Kullanıcıyı ve rollerinden gelen yetkileri yükler.
 * Oturum (refresh ailesi) iptal edilmişse null döner → access token hemen geçersizleşir.
 * Kısa süreli bellek önbelleği (10 sn) ile her istekte veritabanı yükü azaltılır.
 */
@Injectable()
export class UserAccessLoader {
  private cache = new Map<string, { at: number; user: AuthUser | null }>();
  private readonly ttlMs = 10_000;

  constructor(private readonly prisma: PrismaService) {}

  invalidate(userId?: string) {
    if (!userId) return this.cache.clear();
    for (const k of this.cache.keys()) if (k.startsWith(`${userId}:`)) this.cache.delete(k);
  }

  /** Arka plan işleri için: oturum kontrolü yapmadan kullanıcının güncel yetkilerini yükler. */
  async loadForJob(userId: string): Promise<AuthUser | null> {
    const session = await this.prisma.raw.refreshToken.findFirst({ where: { userId }, orderBy: { createdAt: 'desc' } });
    return this.load(userId, session?.familyId ?? 'job', true);
  }

  async load(userId: string, sessionId: string, skipSession = false): Promise<AuthUser | null> {
    const key = `${userId}:${sessionId}`;
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < this.ttlMs && !skipSession) return hit.user;

    const [user, session] = await Promise.all([
      this.prisma.db.user.findFirst({
        where: { id: userId, isActive: true },
        include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } },
      }),
      skipSession
        ? Promise.resolve(true)
        : this.prisma.raw.refreshToken.findFirst({ where: { familyId: sessionId, revokedAt: null, expiresAt: { gt: new Date() } } }),
    ]);

    let result: AuthUser | null = null;
    if (user && session) {
      const activeRoles = user.roles.filter((r) => !r.role.deletedAt);
      const grants = mergeGrants(
        activeRoles.flatMap((r) => r.role.permissions.map((p) => ({ code: p.permission.code, scope: p.scope as PermissionScope }))),
      );
      result = new AuthUser(
        user.id,
        user.email,
        user.employeeId,
        activeRoles.map((r) => r.role.code),
        grants,
        sessionId,
        activeRoles.map((r) => r.branchId).filter((b): b is string => !!b),
      );
    }
    if (!skipSession) this.cache.set(key, { at: Date.now(), user: result });
    return result;
  }
}
