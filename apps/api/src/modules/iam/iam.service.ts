import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PERMISSIONS, type PaginationInput, type PermissionScope } from '@iks/shared';
import { randomBytes } from 'crypto';
import { z } from 'zod';
import { roleSchema, userSchema } from '@iks/shared';
import { UserAccessLoader } from '../../common/auth/user-access.loader';
import { orderBy, pageArgs, paged } from '../../common/http/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthService } from '../auth/auth.service';
import { hashPassword } from '../auth/password';

type RoleInput = z.infer<typeof roleSchema>;
type UserInput = z.infer<typeof userSchema>;

/** Rastgele, politika uyumlu geçici şifre. */
export function generateTempPassword() {
  return `Ik${randomBytes(6).toString('base64url')}7a`;
}

@Injectable()
export class IamService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: UserAccessLoader,
    private readonly auth: AuthService,
  ) {}

  listPermissions() {
    return this.prisma.db.permission.findMany({ orderBy: [{ module: 'asc' }, { action: 'asc' }] });
  }

  listRoles() {
    return this.prisma.db.role.findMany({
      orderBy: { name: 'asc' },
      include: { permissions: { include: { permission: true } }, _count: { select: { users: true } } },
    });
  }

  private async grantsToRows(grants: RoleInput['grants']) {
    const unknown = grants.filter((g) => !(g.permission in PERMISSIONS));
    if (unknown.length) throw new BadRequestException(`Bilinmeyen yetki: ${unknown.map((u) => u.permission).join(', ')}`);
    const perms = await this.prisma.db.permission.findMany({ where: { code: { in: grants.map((g) => g.permission) } } });
    const byCode = new Map(perms.map((p) => [p.code, p.id]));
    return grants.map((g) => ({ permissionId: byCode.get(g.permission)!, scope: g.scope as PermissionScope }));
  }

  async createRole(input: RoleInput) {
    if (await this.prisma.db.role.findFirst({ where: { code: input.code } })) throw new ConflictException('Bu rol kodu kullanılıyor');
    const rows = await this.grantsToRows(input.grants);
    const role = await this.prisma.db.role.create({ data: { name: input.name, code: input.code, description: input.description } });
    await this.prisma.db.rolePermission.createMany({ data: rows.map((r) => ({ ...r, roleId: role.id })) });
    return role;
  }

  async updateRole(id: string, input: RoleInput) {
    const role = await this.prisma.db.role.findFirst({ where: { id } });
    if (!role) throw new NotFoundException('Rol bulunamadı');
    if (role.isSystem && role.code !== input.code) throw new ForbiddenException('Sistem rolünün kodu değiştirilemez');
    const rows = await this.grantsToRows(input.grants);
    const before = await this.prisma.db.rolePermission.findMany({ where: { roleId: id }, include: { permission: true } });
    await this.prisma.raw.$transaction([
      this.prisma.raw.rolePermission.deleteMany({ where: { roleId: id } }),
      this.prisma.raw.rolePermission.createMany({ data: rows.map((r) => ({ ...r, roleId: id })) }),
    ]);
    await this.prisma.audit('UPDATE', 'RolePermission', id, {
      before: before.map((b) => `${b.permission.code}:${b.scope}`),
      after: input.grants.map((g) => `${g.permission}:${g.scope}`),
    });
    const updated = await this.prisma.db.role.update({ where: { id }, data: { name: input.name, code: input.code, description: input.description } });
    this.access.invalidate();
    return updated;
  }

  async deleteRole(id: string) {
    const role = await this.prisma.db.role.findFirst({ where: { id }, include: { _count: { select: { users: true } } } });
    if (!role) throw new NotFoundException('Rol bulunamadı');
    if (role.isSystem) throw new ForbiddenException('Sistem rolleri silinemez');
    if (role._count.users > 0) throw new ConflictException('Bu role atanmış kullanıcılar var');
    await this.prisma.db.role.delete({ where: { id } });
  }

  async listUsers(q: PaginationInput) {
    const where = q.q ? { email: { contains: q.q, mode: 'insensitive' as const } } : {};
    const [items, total] = await Promise.all([
      this.prisma.db.user.findMany({
        where,
        ...pageArgs(q),
        orderBy: orderBy(q.sort, q.order, ['email', 'createdAt', 'lastLoginAt'], 'email'),
        select: {
          id: true, email: true, isActive: true, totpEnabled: true, lockedUntil: true, lastLoginAt: true, createdAt: true,
          employee: { select: { id: true, firstName: true, lastName: true, employeeNo: true } },
          roles: { select: { role: { select: { id: true, name: true, code: true } } } },
        },
      }),
      this.prisma.db.user.count({ where }),
    ]);
    return paged(items, total, q);
  }

  async createUser(input: UserInput) {
    if (await this.prisma.db.user.findFirst({ where: { email: input.email } })) throw new ConflictException('Bu e-posta ile bir kullanıcı var');
    const tempPassword = input.password ?? generateTempPassword();
    const user = await this.prisma.db.user.create({
      data: {
        email: input.email,
        passwordHash: await hashPassword(tempPassword),
        employeeId: input.employeeId ?? null,
        isActive: input.isActive,
        mustChangePassword: !input.password,
      },
    });
    await this.prisma.db.userRole.createMany({ data: input.roleIds.map((roleId) => ({ userId: user.id, roleId })) });
    return { id: user.id, email: user.email, temporaryPassword: input.password ? undefined : tempPassword };
  }

  async updateUser(id: string, input: Partial<UserInput>, actorId: string) {
    const user = await this.prisma.db.user.findFirst({ where: { id } });
    if (!user) throw new NotFoundException('Kullanıcı bulunamadı');
    if (id === actorId && input.isActive === false) throw new ForbiddenException('Kendi hesabınızı pasifleştiremezsiniz');
    await this.prisma.db.user.update({
      where: { id },
      data: {
        email: input.email,
        isActive: input.isActive,
        employeeId: input.employeeId === undefined ? undefined : input.employeeId,
      },
    });
    if (input.roleIds) {
      const before = await this.prisma.db.userRole.findMany({ where: { userId: id }, include: { role: true } });
      await this.prisma.raw.$transaction([
        this.prisma.raw.userRole.deleteMany({ where: { userId: id } }),
        this.prisma.raw.userRole.createMany({ data: input.roleIds.map((roleId) => ({ userId: id, roleId })) }),
      ]);
      await this.prisma.audit('UPDATE', 'UserRole', id, { before: before.map((b) => b.role.code), after: input.roleIds });
    }
    if (input.isActive === false) await this.auth.revokeAllForUser(id);
    this.access.invalidate(id);
    return { id };
  }

  async resetPassword(id: string) {
    const user = await this.prisma.db.user.findFirst({ where: { id } });
    if (!user) throw new NotFoundException('Kullanıcı bulunamadı');
    const temporaryPassword = generateTempPassword();
    await this.prisma.db.user.update({
      where: { id },
      data: { passwordHash: await hashPassword(temporaryPassword), mustChangePassword: true, failedLoginCount: 0, lockedUntil: null },
    });
    await this.auth.revokeAllForUser(id);
    return { temporaryPassword };
  }

  async unlock(id: string) {
    await this.prisma.db.user.update({ where: { id }, data: { failedLoginCount: 0, lockedUntil: null } });
  }

  async resetTwoFactor(id: string) {
    await this.prisma.db.user.update({ where: { id }, data: { totpEnabled: false, totpSecretEnc: null } });
    await this.auth.revokeAllForUser(id);
  }
}
