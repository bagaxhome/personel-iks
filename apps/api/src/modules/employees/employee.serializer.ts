import { Injectable } from '@nestjs/common';
import type { PermissionCode } from '@iks/shared';
import { maskIban, maskTckn } from '@iks/shared';
import { AccessService } from '../../common/auth/access.service';
import type { AuthUser } from '../../common/auth/auth-user';
import { CryptoService } from '../../common/crypto/crypto.service';

export interface FieldAccess {
  nationalId: boolean;
  salary: boolean;
  bank: boolean;
  health: boolean;
  family: boolean;
}

/** Şifreli alanları çözer ve kullanıcının alan yetkilerine göre gizler/maskeler. */
@Injectable()
export class EmployeeSerializer {
  constructor(
    private readonly crypto: CryptoService,
    private readonly access: AccessService,
  ) {}

  async fieldAccess(user: AuthUser, employeeId: string): Promise<FieldAccess> {
    const check = (c: PermissionCode) => this.access.canAccessEmployee(user, c, employeeId);
    const [nationalId, salary, bank, health, family] = await Promise.all([
      check('field:national-id:view'),
      check('field:salary:view'),
      check('field:bank:view'),
      check('field:health:view'),
      check('field:family:view'),
    ]);
    return { nationalId, salary, bank, health, family };
  }

  /** Liste görünümü: hassas alan içermez. */
  listItem(e: any) {
    const a = e.assignments?.[0];
    return {
      id: e.id,
      employeeNo: e.employeeNo,
      firstName: e.firstName,
      lastName: e.lastName,
      fullName: `${e.firstName} ${e.lastName}`,
      gender: e.gender,
      phone: e.phone,
      workEmail: e.workEmail,
      hireDate: e.hireDate,
      employmentType: e.employmentType,
      status: e.status,
      photoKey: e.photoKey ? true : false,
      branch: a?.branch ? { id: a.branch.id, name: a.branch.name } : null,
      orgUnit: a?.orgUnit ? { id: a.orgUnit.id, name: a.orgUnit.name } : null,
      position: a?.position ? { id: a.position.id, title: a.position.title } : null,
      manager: a?.manager ? { id: a.manager.id, fullName: `${a.manager.firstName} ${a.manager.lastName}` } : null,
    };
  }

  detail(e: any, fa: FieldAccess) {
    const d = (v: any) => this.crypto.decryptNullable(v);
    const nationalId = d(e.nationalIdEnc)!;
    const disability = d(e.disabilityDegreeEnc);
    const {
      nationalIdEnc, nationalIdHash, bloodTypeEnc, addressEnc, sgkNoEnc, disabilityDegreeEnc, healthNotesEnc,
      assignments, salaryRecords, bankAccounts, familyMembers, ...rest
    } = e;
    return {
      ...rest,
      ...this.listItem(e),
      nationalId: fa.nationalId ? nationalId : maskTckn(nationalId),
      nationalIdMasked: !fa.nationalId,
      address: fa.nationalId ? d(addressEnc) : null,
      sgkNo: fa.nationalId ? d(sgkNoEnc) : null,
      bloodType: fa.health ? d(bloodTypeEnc) : null,
      disabilityDegree: fa.health && disability ? Number(disability) : null,
      healthNotes: fa.health ? d(healthNotesEnc) : null,
      currentAssignment: assignments?.[0] ?? null,
      currentSalary: fa.salary && salaryRecords?.[0] ? this.salary(salaryRecords[0]) : null,
      bankAccounts: bankAccounts?.map((b: any) => this.bankAccount(b, fa.bank)) ?? [],
      fieldAccess: fa,
    };
  }

  salary(s: any) {
    const { grossAmountEnc, ...rest } = s;
    return { ...rest, grossAmount: Number(this.crypto.decrypt(grossAmountEnc)) };
  }

  bankAccount(b: any, full: boolean) {
    const { ibanEnc, ibanHash, ...rest } = b;
    const iban = this.crypto.decrypt(ibanEnc);
    return { ...rest, iban: full ? iban : maskIban(iban), masked: !full };
  }

  familyMember(f: any) {
    const { nationalIdEnc, disabilityDegreeEnc, ...rest } = f;
    const dis = this.crypto.decryptNullable(disabilityDegreeEnc);
    return { ...rest, nationalId: this.crypto.decryptNullable(nationalIdEnc), disabilityDegree: dis ? Number(dis) : null };
  }
}
