import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { PermissionCode } from '@iks/shared';
import {
  bankAccountSchema, certificationSchema, drivingLicenseSchema, educationSchema, emergencyContactSchema, familyMemberSchema, languageSchema,
} from '@iks/shared';
import type { ZodTypeAny } from 'zod';
import { AccessService } from '../../common/auth/access.service';
import type { AuthUser } from '../../common/auth/auth-user';
import { CryptoService } from '../../common/crypto/crypto.service';
import { PrismaService } from '../../prisma/prisma.service';
import { EmployeeSerializer } from './employee.serializer';

interface RecordDef {
  model: 'emergencyContact' | 'education' | 'certification' | 'employeeLanguage' | 'drivingLicense' | 'familyMember' | 'bankAccount';
  schema: ZodTypeAny;
  viewPermission: PermissionCode;
  orderBy: Record<string, 'asc' | 'desc'>;
  toDb?: (input: any, crypto: CryptoService) => Record<string, unknown>;
  fromDb?: (row: any, s: EmployeeSerializer, full: boolean) => unknown;
}

/** Personel alt kayıtları: /employees/:id/<kaynak> */
export const RECORDS: Record<string, RecordDef> = {
  'emergency-contacts': { model: 'emergencyContact', schema: emergencyContactSchema, viewPermission: 'employee:view', orderBy: { createdAt: 'asc' } },
  educations: { model: 'education', schema: educationSchema, viewPermission: 'employee:view', orderBy: { graduationYear: 'desc' } },
  certifications: { model: 'certification', schema: certificationSchema, viewPermission: 'employee:view', orderBy: { issueDate: 'desc' } },
  languages: { model: 'employeeLanguage', schema: languageSchema, viewPermission: 'employee:view', orderBy: { language: 'asc' } },
  'driving-licenses': { model: 'drivingLicense', schema: drivingLicenseSchema, viewPermission: 'employee:view', orderBy: { issueDate: 'desc' } },
  'family-members': {
    model: 'familyMember',
    schema: familyMemberSchema,
    viewPermission: 'field:family:view',
    orderBy: { birthDate: 'asc' },
    toDb: ({ nationalId, disabilityDegree, ...rest }, c) => ({
      ...rest,
      ...(nationalId !== undefined ? { nationalIdEnc: c.encryptNullable(nationalId) } : {}),
      ...(disabilityDegree !== undefined ? { disabilityDegreeEnc: c.encryptNullable(disabilityDegree) } : {}),
    }),
    fromDb: (row, s) => s.familyMember(row),
  },
  'bank-accounts': {
    model: 'bankAccount',
    schema: bankAccountSchema,
    viewPermission: 'employee:view',
    orderBy: { isPrimary: 'desc' },
    toDb: ({ iban, ...rest }, c) => ({
      ...rest,
      ...(iban !== undefined ? { ibanEnc: c.encrypt(iban), ibanHash: c.blindIndex(iban), ibanLast4: iban.slice(-4) } : {}),
    }),
    fromDb: (row, s, full) => s.bankAccount(row, full),
  },
};

@Injectable()
export class EmployeeRecordsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly access: AccessService,
    private readonly serializer: EmployeeSerializer,
  ) {}

  def(resource: string): RecordDef {
    const d = RECORDS[resource];
    if (!d) throw new NotFoundException('Kaynak bulunamadı');
    return d;
  }

  private delegate(d: RecordDef) {
    return (this.prisma.db as any)[d.model];
  }

  private async exists(employeeId: string) {
    if (!(await this.prisma.db.employee.findFirst({ where: { id: employeeId }, select: { id: true } }))) {
      throw new NotFoundException('Personel bulunamadı');
    }
  }

  async list(user: AuthUser, employeeId: string, resource: string) {
    const d = this.def(resource);
    await this.access.assertEmployeeAccess(user, 'employee:view', employeeId);
    await this.access.assertEmployeeAccess(user, d.viewPermission, employeeId);
    const full = resource === 'bank-accounts' ? await this.access.canAccessEmployee(user, 'field:bank:view', employeeId) : true;
    const rows = await this.delegate(d).findMany({ where: { employeeId }, orderBy: d.orderBy });
    return rows.map((r: any) => (d.fromDb ? d.fromDb(r, this.serializer, full) : r));
  }

  parse(resource: string, body: unknown, partial: boolean) {
    const d = this.def(resource);
    const schema: any = partial && typeof (d.schema as any).partial === 'function' ? (d.schema as any).partial() : d.schema;
    const r = schema.safeParse(body);
    if (!r.success) {
      throw new BadRequestException({
        message: 'Girilen bilgiler geçersiz',
        errors: r.error.issues.map((i: any) => ({ path: i.path.join('.'), message: i.message })),
      });
    }
    return r.data;
  }

  private async assertWrite(user: AuthUser, employeeId: string, d: RecordDef) {
    await this.access.assertEmployeeAccess(user, 'employee:update', employeeId);
    if (d.viewPermission !== 'employee:view') await this.access.assertEmployeeAccess(user, d.viewPermission, employeeId);
    if (d.model === 'bankAccount') await this.access.assertEmployeeAccess(user, 'field:bank:view', employeeId);
  }

  async create(user: AuthUser, employeeId: string, resource: string, body: unknown) {
    const d = this.def(resource);
    await this.assertWrite(user, employeeId, d);
    await this.exists(employeeId);
    const input = this.parse(resource, body, false);
    if (d.model === 'bankAccount' && input.isPrimary) {
      await this.prisma.db.bankAccount.updateMany({ where: { employeeId }, data: { isPrimary: false } });
    }
    const row = await this.delegate(d).create({ data: { ...(d.toDb ? d.toDb(input, this.crypto) : input), employeeId } });
    return d.fromDb ? d.fromDb(row, this.serializer, true) : row;
  }

  async update(user: AuthUser, employeeId: string, resource: string, recordId: string, body: unknown) {
    const d = this.def(resource);
    await this.assertWrite(user, employeeId, d);
    const existing = await this.delegate(d).findFirst({ where: { id: recordId, employeeId } });
    if (!existing) throw new NotFoundException('Kayıt bulunamadı');
    const input = this.parse(resource, body, true);
    if (d.model === 'bankAccount' && input.isPrimary) {
      await this.prisma.db.bankAccount.updateMany({ where: { employeeId, id: { not: recordId } }, data: { isPrimary: false } });
    }
    const row = await this.delegate(d).update({ where: { id: recordId }, data: d.toDb ? d.toDb(input, this.crypto) : input });
    return d.fromDb ? d.fromDb(row, this.serializer, true) : row;
  }

  async remove(user: AuthUser, employeeId: string, resource: string, recordId: string) {
    const d = this.def(resource);
    await this.assertWrite(user, employeeId, d);
    const existing = await this.delegate(d).findFirst({ where: { id: recordId, employeeId } });
    if (!existing) throw new NotFoundException('Kayıt bulunamadı');
    await this.delegate(d).delete({ where: { id: recordId } });
  }
}
