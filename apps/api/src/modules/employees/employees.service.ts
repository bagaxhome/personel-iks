import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@iks/db';
import {
  assignmentSchema, salarySchema, type CreateEmployeeInput, type EmployeeListQuery, type UpdateEmployeeInput,
} from '@iks/shared';
import { z } from 'zod';
import { AccessService } from '../../common/auth/access.service';
import type { AuthUser } from '../../common/auth/auth-user';
import { CryptoService } from '../../common/crypto/crypto.service';
import { orderBy, pageArgs, paged } from '../../common/http/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthService } from '../auth/auth.service';
import { hashPassword } from '../auth/password';
import { generateTempPassword } from '../iam/iam.service';
import { EmployeeSerializer } from './employee.serializer';

const DAY = 86_400_000;
export const currentAssignmentInclude = {
  where: { validTo: null },
  take: 1,
  orderBy: { validFrom: 'desc' as const },
  include: {
    branch: { select: { id: true, name: true, code: true } },
    orgUnit: { select: { id: true, name: true, code: true } },
    position: { select: { id: true, title: true, code: true } },
    manager: { select: { id: true, firstName: true, lastName: true } },
    costCenter: { select: { id: true, code: true, name: true } },
    company: { select: { id: true, title: true } },
  },
};

/** Sıralanabilir alanlar (istemciden gelen ad → Prisma orderBy). */
const SORTS: Record<string, (o: 'asc' | 'desc') => Prisma.EmployeeOrderByWithRelationInput | Prisma.EmployeeOrderByWithRelationInput[]> = {
  employeeNo: (o) => ({ employeeNo: o }),
  firstName: (o) => [{ firstName: o }, { lastName: o }],
  lastName: (o) => [{ lastName: o }, { firstName: o }],
  hireDate: (o) => ({ hireDate: o }),
  status: (o) => ({ status: o }),
};

@Injectable()
export class EmployeesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly access: AccessService,
    private readonly serializer: EmployeeSerializer,
    private readonly auth: AuthService,
  ) {}

  private get db() {
    return this.prisma.db;
  }

  /** Liste filtresi: kapsam + arama + filtreler. */
  async buildWhere(user: AuthUser, q: Partial<EmployeeListQuery>, permission: 'employee:view' | 'employee:export' = 'employee:view') {
    const scope = await this.access.employeeFilter(user, permission);
    if (!scope) throw new ForbiddenException('Personel listesine erişim yetkiniz yok');
    const and: Prisma.EmployeeWhereInput[] = [scope];
    if (q.q) {
      const words = q.q.split(/\s+/).filter(Boolean).slice(0, 4);
      for (const w of words) {
        and.push({
          OR: [
            { firstName: { contains: w, mode: 'insensitive' } },
            { lastName: { contains: w, mode: 'insensitive' } },
            { employeeNo: { contains: w } },
            { workEmail: { contains: w, mode: 'insensitive' } },
          ],
        });
      }
    }
    if (q.nationalId) and.push({ nationalIdHash: this.crypto.blindIndex(q.nationalId) });
    if (q.status) and.push({ status: q.status });
    if (q.employmentType) and.push({ employmentType: q.employmentType });
    if (q.gender) and.push({ gender: q.gender });
    if (q.hiredFrom || q.hiredTo) and.push({ hireDate: { gte: q.hiredFrom, lte: q.hiredTo } });
    const a: Prisma.EmploymentAssignmentWhereInput = {};
    if (q.companyId) a.companyId = q.companyId;
    if (q.branchId) a.branchId = q.branchId;
    if (q.orgUnitId) a.orgUnitId = q.orgUnitId;
    if (q.positionId) a.positionId = q.positionId;
    if (Object.keys(a).length) and.push({ assignments: { some: { ...a, validTo: null, deletedAt: null } } });
    return { AND: and } satisfies Prisma.EmployeeWhereInput;
  }

  async list(user: AuthUser, q: EmployeeListQuery) {
    const where = await this.buildWhere(user, q);
    const sort = (q.sort && SORTS[q.sort]) || SORTS.lastName;
    const [rows, total] = await Promise.all([
      this.db.employee.findMany({ where, ...pageArgs(q), orderBy: sort(q.order), include: { assignments: currentAssignmentInclude } }),
      this.db.employee.count({ where }),
    ]);
    return paged(rows.map((r) => this.serializer.listItem(r)), total, q);
  }

  async findRaw(id: string) {
    const e = await this.db.employee.findFirst({
      where: { id },
      include: {
        assignments: currentAssignmentInclude,
        salaryRecords: { where: { validTo: null }, take: 1, orderBy: { validFrom: 'desc' } },
        bankAccounts: { orderBy: { isPrimary: 'desc' } },
        user: { select: { id: true, email: true, isActive: true, totpEnabled: true, lastLoginAt: true } },
      },
    });
    if (!e) throw new NotFoundException('Personel bulunamadı');
    return e;
  }

  async get(user: AuthUser, id: string) {
    await this.access.assertEmployeeAccess(user, 'employee:view', id);
    const e = await this.findRaw(id);
    const fa = await this.serializer.fieldAccess(user, id);
    const shown = Object.entries(fa).filter(([k, v]) => v && k !== 'family').map(([k]) => k);
    if (shown.length && user.employeeId !== id) {
      await this.prisma.audit('VIEW_SENSITIVE', 'Employee', id, { after: { fields: shown } });
    }
    return this.serializer.detail(e, fa);
  }

  private async nextEmployeeNo(): Promise<string> {
    for (;;) {
      const [{ n }] = await this.prisma.raw.$queryRaw<{ n: bigint }[]>`SELECT nextval('employee_no_seq') AS n`;
      const no = String(n).padStart(6, '0');
      if (!(await this.prisma.raw.employee.findFirst({ where: { employeeNo: no } }))) return no;
    }
  }

  private async assertUniqueIdentity(nationalId: string, exceptId?: string) {
    const dup = await this.db.employee.findFirst({ where: { nationalIdHash: this.crypto.blindIndex(nationalId), id: exceptId ? { not: exceptId } : undefined } });
    if (dup) throw new ConflictException(`Bu kimlik numarasıyla kayıtlı bir personel var (sicil no ${dup.employeeNo})`);
  }

  /** Atama girdisini doğrular; yönetici verilmemişse birim yöneticisi varsayılır. */
  private async resolveAssignment(input: z.infer<typeof assignmentSchema>, employeeId?: string) {
    const [branch, unit, position] = await Promise.all([
      this.db.branch.findFirst({ where: { id: input.branchId } }),
      this.db.orgUnit.findFirst({ where: { id: input.orgUnitId } }),
      this.db.position.findFirst({ where: { id: input.positionId } }),
    ]);
    if (!branch || !unit || !position) throw new BadRequestException('Şube, birim veya pozisyon bulunamadı');
    if ([branch.companyId, unit.companyId, position.companyId].some((c) => c !== input.companyId)) {
      throw new BadRequestException('Şube, birim ve pozisyon aynı şirkete ait olmalı');
    }
    let managerEmployeeId = input.managerEmployeeId ?? null;
    if (!managerEmployeeId) managerEmployeeId = await this.nearestUnitManager(unit.id, employeeId);
    if (managerEmployeeId && managerEmployeeId === employeeId) throw new BadRequestException('Personel kendi yöneticisi olamaz');
    if (managerEmployeeId && !(await this.db.employee.findFirst({ where: { id: managerEmployeeId } }))) {
      throw new BadRequestException('Yönetici bulunamadı');
    }
    return { ...input, managerEmployeeId, costCenterId: input.costCenterId ?? unit.costCenterId ?? null };
  }

  /** Birimin (yoksa en yakın üst birimin) yöneticisi; personelin kendisi hariç. */
  private async nearestUnitManager(orgUnitId: string, exceptEmployeeId?: string): Promise<string | null> {
    let cur: string | null = orgUnitId;
    for (let depth = 0; cur && depth < 20; depth++) {
      const u: { managerEmployeeId: string | null; parentId: string | null } | null = await this.db.orgUnit.findFirst({
        where: { id: cur },
        select: { managerEmployeeId: true, parentId: true },
      });
      if (!u) return null;
      if (u.managerEmployeeId && u.managerEmployeeId !== exceptEmployeeId) return u.managerEmployeeId;
      cur = u.parentId;
    }
    return null;
  }

  private encryptedFields(input: Partial<UpdateEmployeeInput>) {
    const out: Record<string, unknown> = {};
    if (input.nationalId !== undefined) {
      out.nationalIdEnc = this.crypto.encrypt(input.nationalId);
      out.nationalIdHash = this.crypto.blindIndex(input.nationalId);
    }
    if (input.bloodType !== undefined) out.bloodTypeEnc = this.crypto.encryptNullable(input.bloodType);
    if (input.address !== undefined) out.addressEnc = this.crypto.encryptNullable(input.address);
    if (input.sgkNo !== undefined) out.sgkNoEnc = this.crypto.encryptNullable(input.sgkNo);
    if (input.disabilityDegree !== undefined) out.disabilityDegreeEnc = this.crypto.encryptNullable(input.disabilityDegree);
    if (input.healthNotes !== undefined) out.healthNotesEnc = this.crypto.encryptNullable(input.healthNotes);
    return out;
  }

  private plainFields(input: Partial<UpdateEmployeeInput>) {
    const { nationalId, bloodType, address, sgkNo, disabilityDegree, healthNotes, ...plain } = input;
    return plain;
  }

  async create(user: AuthUser, input: CreateEmployeeInput) {
    await this.assertUniqueIdentity(input.nationalId);
    if (input.salary && !user.can('field:salary:update')) throw new ForbiddenException('Maaş girme yetkiniz yok');
    if (input.employeeNo && (await this.db.employee.findFirst({ where: { employeeNo: input.employeeNo } }))) {
      throw new ConflictException('Bu sicil numarası kullanılıyor');
    }
    const email = input.workEmail?.toLowerCase();
    if (input.createUserAccount && email && (await this.db.user.findFirst({ where: { email } }))) {
      throw new ConflictException('Bu iş e-postasıyla bir kullanıcı hesabı var');
    }
    const assignment = await this.resolveAssignment(input.assignment);
    const employeeNo = input.employeeNo || (await this.nextEmployeeNo());
    const { assignment: _a, salary, createUserAccount, ...fields } = input;

    const employee = await this.db.$transaction(async (tx) => {
      const e = await tx.employee.create({
        data: { ...(this.plainFields(fields) as any), ...this.encryptedFields(fields), employeeNo, workEmail: email } as any,
      });
      await tx.employmentAssignment.create({ data: { ...assignment, validFrom: assignment.validFrom, employeeId: e.id } });
      if (salary) {
        await tx.salaryRecord.create({
          data: { employeeId: e.id, grossAmountEnc: this.crypto.encrypt(String(salary.grossAmount)), currency: salary.currency, payType: salary.payType, validFrom: salary.validFrom, reason: salary.reason ?? 'İşe giriş' },
        });
      }
      return e;
    });

    let account: { email: string; temporaryPassword: string } | undefined;
    if (createUserAccount && email) {
      const role = await this.db.role.findFirst({ where: { code: 'EMPLOYEE' } });
      const temporaryPassword = generateTempPassword();
      const u = await this.db.user.create({
        data: { email, passwordHash: await hashPassword(temporaryPassword), employeeId: employee.id, mustChangePassword: true },
      });
      if (role) await this.db.userRole.create({ data: { userId: u.id, roleId: role.id } });
      account = { email, temporaryPassword };
    }
    return { id: employee.id, employeeNo, userAccount: account };
  }

  async update(user: AuthUser, id: string, input: UpdateEmployeeInput) {
    await this.access.assertEmployeeAccess(user, 'employee:update', id);
    await this.findRaw(id);
    if (input.nationalId) await this.assertUniqueIdentity(input.nationalId, id);
    if (input.employeeNo && (await this.db.employee.findFirst({ where: { employeeNo: input.employeeNo, id: { not: id } } }))) {
      throw new ConflictException('Bu sicil numarası kullanılıyor');
    }
    const fa = await this.serializer.fieldAccess(user, id);
    if (!fa.health && (input.bloodType !== undefined || input.disabilityDegree !== undefined || input.healthNotes !== undefined)) {
      throw new ForbiddenException('Sağlık bilgilerini düzenleme yetkiniz yok');
    }
    if (!fa.nationalId && (input.nationalId !== undefined || input.address !== undefined || input.sgkNo !== undefined)) {
      throw new ForbiddenException('Kimlik bilgilerini düzenleme yetkiniz yok');
    }
    if (input.status === 'TERMINATED') throw new BadRequestException('İşten çıkış için çıkış işlemini kullanın');
    await this.db.employee.update({
      where: { id },
      data: { ...(this.plainFields(input) as any), ...this.encryptedFields(input), workEmail: input.workEmail?.toLowerCase() } as any,
    });
    return this.get(user, id);
  }

  /** Temel işten çıkış (Faz 5'te SGK çıkış kodu, tazminat hesapları ve kontrol listesi eklenecek). */
  async terminate(user: AuthUser, id: string, terminationDate: Date, reason?: string | null) {
    await this.access.assertEmployeeAccess(user, 'employee:update', id);
    const e = await this.findRaw(id);
    if (e.status === 'TERMINATED') throw new ConflictException('Personel zaten ayrılmış');
    if (terminationDate < e.hireDate) throw new BadRequestException('Çıkış tarihi işe giriş tarihinden önce olamaz');
    await this.db.employee.update({ where: { id }, data: { status: 'TERMINATED', terminationDate, terminationReason: reason ?? null } });
    await this.db.employmentAssignment.updateMany({ where: { employeeId: id, validTo: null }, data: { validTo: terminationDate } });
    await this.db.salaryRecord.updateMany({ where: { employeeId: id, validTo: null }, data: { validTo: terminationDate } });
    if (e.user) {
      await this.db.user.update({ where: { id: e.user.id }, data: { isActive: false } });
      await this.auth.revokeAllForUser(e.user.id);
    }
    return { id, status: 'TERMINATED' };
  }

  async remove(user: AuthUser, id: string) {
    await this.access.assertEmployeeAccess(user, 'employee:delete', id);
    const e = await this.findRaw(id);
    if (e.user) {
      await this.db.user.delete({ where: { id: e.user.id } });
      await this.auth.revokeAllForUser(e.user.id);
    }
    await this.db.employee.delete({ where: { id } });
  }

  // ---------- Tarihçe ----------
  async assignments(user: AuthUser, id: string) {
    await this.access.assertEmployeeAccess(user, 'employee:view', id);
    return this.db.employmentAssignment.findMany({
      where: { employeeId: id },
      orderBy: { validFrom: 'desc' },
      include: { ...currentAssignmentInclude.include },
    });
  }

  /** Görev/departman/yönetici değişikliği: mevcut atama bir gün önce kapanır, yenisi açılır. */
  async changeAssignment(user: AuthUser, id: string, input: z.infer<typeof assignmentSchema>) {
    await this.access.assertEmployeeAccess(user, 'employee:update', id);
    const e = await this.findRaw(id);
    if (e.status === 'TERMINATED') throw new BadRequestException('Ayrılmış personele atama yapılamaz');
    const current = e.assignments[0];
    if (current && input.validFrom <= current.validFrom) throw new BadRequestException('Yeni atama, mevcut atamanın başlangıcından sonra olmalı');
    const resolved = await this.resolveAssignment(input, id);
    if (current) await this.db.employmentAssignment.update({ where: { id: current.id }, data: { validTo: new Date(input.validFrom.getTime() - DAY) } });
    return this.db.employmentAssignment.create({ data: { ...resolved, employeeId: id } });
  }

  async salaries(user: AuthUser, id: string) {
    await this.access.assertEmployeeAccess(user, 'employee:view', id);
    if (!(await this.access.canAccessEmployee(user, 'field:salary:view', id))) throw new ForbiddenException('Maaş bilgisini görme yetkiniz yok');
    const rows = await this.db.salaryRecord.findMany({ where: { employeeId: id }, orderBy: { validFrom: 'desc' } });
    await this.prisma.audit('VIEW_SENSITIVE', 'SalaryRecord', id, { after: { fields: ['salaryHistory'] } });
    return rows.map((r) => this.serializer.salary(r));
  }

  async changeSalary(user: AuthUser, id: string, input: z.infer<typeof salarySchema>) {
    if (!(await this.access.canAccessEmployee(user, 'field:salary:update', id))) throw new ForbiddenException('Maaş düzenleme yetkiniz yok');
    const e = await this.findRaw(id);
    if (e.status === 'TERMINATED') throw new BadRequestException('Ayrılmış personelin maaşı değiştirilemez');
    const current = e.salaryRecords[0];
    if (current && input.validFrom <= current.validFrom) throw new BadRequestException('Yeni maaş, mevcut maaşın başlangıcından sonra geçerli olmalı');
    if (current) await this.db.salaryRecord.update({ where: { id: current.id }, data: { validTo: new Date(input.validFrom.getTime() - DAY) } });
    const row = await this.db.salaryRecord.create({
      data: { employeeId: id, grossAmountEnc: this.crypto.encrypt(String(input.grossAmount)), currency: input.currency, payType: input.payType, validFrom: input.validFrom, reason: input.reason },
    });
    return this.serializer.salary(row);
  }

  // ---------- Fotoğraf ----------
  async setPhoto(user: AuthUser, id: string, key: string) {
    await this.access.assertEmployeeAccess(user, 'employee:update', id);
    await this.db.employee.update({ where: { id }, data: { photoKey: key } });
  }

  async photoKey(user: AuthUser, id: string) {
    await this.access.assertEmployeeAccess(user, 'employee:view', id);
    const e = await this.findRaw(id);
    if (!e.photoKey) throw new NotFoundException('Fotoğraf yok');
    return e.photoKey;
  }
}
