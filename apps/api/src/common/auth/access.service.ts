import { ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma } from '@iks/db';
import type { PermissionCode, PermissionScope } from '@iks/shared';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser } from './auth-user';

/**
 * Kapsam (scope) bazlı veri erişimi:
 *  own     → yalnızca kendi personel kaydı
 *  team    → yöneticisi olduğu birimlerin tüm alt hiyerarşisi + doğrudan/dolaylı bağlıları (+ kendisi)
 *  branch  → kendi şubesi (ve rolün sınırlandığı şubeler)
 *  company / all → tümü (tek şirket kurulumu)
 */
@Injectable()
export class AccessService {
  constructor(private readonly prisma: PrismaService) {}

  /** Yöneticinin ekibindeki personel kimlikleri (tüm alt hiyerarşi). */
  async teamEmployeeIds(managerEmployeeId: string): Promise<string[]> {
    const rows = await this.prisma.raw.$queryRaw<{ id: string }[]>(Prisma.sql`
      WITH RECURSIVE units AS (
        SELECT id FROM org_units WHERE "managerEmployeeId" = ${managerEmployeeId}::uuid AND "deletedAt" IS NULL
        UNION
        SELECT o.id FROM org_units o JOIN units u ON o."parentId" = u.id WHERE o."deletedAt" IS NULL
      ),
      reports AS (
        SELECT "employeeId" FROM employment_assignments
          WHERE "managerEmployeeId" = ${managerEmployeeId}::uuid AND "validTo" IS NULL AND "deletedAt" IS NULL
        UNION
        SELECT a."employeeId" FROM employment_assignments a JOIN reports r ON a."managerEmployeeId" = r."employeeId"
          WHERE a."validTo" IS NULL AND a."deletedAt" IS NULL
      )
      SELECT "employeeId"::text AS id FROM employment_assignments
        WHERE "orgUnitId" IN (SELECT id FROM units) AND "validTo" IS NULL AND "deletedAt" IS NULL
      UNION SELECT "employeeId"::text FROM reports
      UNION SELECT ${managerEmployeeId}::text
    `);
    return rows.map((r) => r.id);
  }

  private async branchIds(user: AuthUser): Promise<string[]> {
    const ids = new Set(user.roleBranchIds);
    if (user.employeeId) {
      const a = await this.prisma.db.employmentAssignment.findFirst({ where: { employeeId: user.employeeId, validTo: null } });
      if (a) ids.add(a.branchId);
    }
    return [...ids];
  }

  /** Bir kapsam için personel filtresi. null = erişim yok. */
  async employeeFilterForScope(user: AuthUser, scope: PermissionScope | null): Promise<Prisma.EmployeeWhereInput | null> {
    switch (scope) {
      case null:
        return null;
      case 'all':
      case 'company':
        return {};
      case 'branch': {
        const ids = await this.branchIds(user);
        return { assignments: { some: { validTo: null, deletedAt: null, branchId: { in: ids } } } };
      }
      case 'team':
        return user.employeeId ? { id: { in: await this.teamEmployeeIds(user.employeeId) } } : null;
      case 'own':
        return user.employeeId ? { id: user.employeeId } : null;
    }
  }

  employeeFilter(user: AuthUser, permission: PermissionCode) {
    return this.employeeFilterForScope(user, user.scopeOf(permission));
  }

  /** Kullanıcı bu personel üzerinde bu yetkiyi kullanabilir mi? */
  async canAccessEmployee(user: AuthUser, permission: PermissionCode, employeeId: string): Promise<boolean> {
    const scope = user.scopeOf(permission);
    if (!scope) return false;
    if (scope === 'all' || scope === 'company') return true;
    if (scope === 'own') return user.employeeId === employeeId;
    const filter = await this.employeeFilterForScope(user, scope);
    if (!filter) return false;
    const count = await this.prisma.db.employee.count({ where: { AND: [filter, { id: employeeId }] } });
    return count > 0;
  }

  async assertEmployeeAccess(user: AuthUser, permission: PermissionCode, employeeId: string) {
    if (!(await this.canAccessEmployee(user, permission, employeeId))) {
      throw new ForbiddenException('Bu personel kaydına erişim yetkiniz yok');
    }
  }
}
