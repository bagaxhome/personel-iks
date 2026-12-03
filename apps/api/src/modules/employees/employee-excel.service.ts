import { Injectable, Logger } from '@nestjs/common';
import {
  createEmployeeSchema, EMPLOYEE_STATUSES, EMPLOYMENT_TYPES, formatDateTr, GENDERS, IDENTITY_TYPES, parseDateTr,
  type EmployeeListQuery,
} from '@iks/shared';
import ExcelJS from 'exceljs';
import { AccessService } from '../../common/auth/access.service';
import type { AuthUser } from '../../common/auth/auth-user';
import { CryptoService } from '../../common/crypto/crypto.service';
import { PrismaService } from '../../prisma/prisma.service';
import { currentAssignmentInclude, EmployeesService } from './employees.service';

/** İçe aktarma şablonunun kolonları (sıra önemli). * = zorunlu */
export const IMPORT_COLUMNS = [
  { key: 'employeeNo', header: 'Sicil No', note: 'Boş bırakılırsa otomatik verilir' },
  { key: 'firstName', header: 'Ad*' },
  { key: 'lastName', header: 'Soyad*' },
  { key: 'identityType', header: 'Kimlik Türü', note: 'T.C. Kimlik No / Yabancı Kimlik No / Pasaport (boşsa T.C.)' },
  { key: 'nationalId', header: 'Kimlik No*' },
  { key: 'birthDate', header: 'Doğum Tarihi*', note: 'GG.AA.YYYY' },
  { key: 'birthPlace', header: 'Doğum Yeri' },
  { key: 'gender', header: 'Cinsiyet*', note: 'Erkek / Kadın' },
  { key: 'phone', header: 'Telefon' },
  { key: 'workEmail', header: 'İş E-postası' },
  { key: 'hireDate', header: 'İşe Giriş Tarihi*', note: 'GG.AA.YYYY' },
  { key: 'employmentType', header: 'Çalışma Şekli*', note: 'Tam zamanlı / Yarı zamanlı / Sözleşmeli / Stajyer' },
  { key: 'branchCode', header: 'Şube Kodu*' },
  { key: 'orgUnitCode', header: 'Birim Kodu*' },
  { key: 'positionCode', header: 'Pozisyon Kodu*' },
  { key: 'managerEmployeeNo', header: 'Yönetici Sicil No' },
  { key: 'grossSalary', header: 'Brüt Maaş', note: 'Yalnızca maaş yetkisi olanlar için işlenir' },
] as const;

export interface ImportError {
  row: number;
  field?: string;
  message: string;
}

const reverse = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [v.toLocaleLowerCase('tr'), k]));
const GENDER_BY_LABEL = reverse(GENDERS);
const TYPE_BY_LABEL = reverse(EMPLOYMENT_TYPES);
const ID_BY_LABEL = reverse(IDENTITY_TYPES);

function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return formatDateTr(v);
  if (typeof v === 'object') {
    if ('text' in v) return String((v as any).text);
    if ('result' in v) return String((v as any).result ?? '');
    if ('richText' in v) return (v as any).richText.map((r: any) => r.text).join('');
  }
  return String(v).trim();
}

@Injectable()
export class EmployeeExcelService {
  private readonly logger = new Logger(EmployeeExcelService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly access: AccessService,
    private readonly employees: EmployeesService,
  ) {}

  /** Filtreye uyan personeli Excel'e aktarır. Hassas kolonlar yalnızca yetki kapsamı "şirket" ise eklenir. */
  async export(user: AuthUser, q: Partial<EmployeeListQuery>): Promise<Buffer> {
    const where = await this.employees.buildWhere(user, q, 'employee:export');
    const rows = await this.prisma.db.employee.findMany({
      where,
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      include: {
        assignments: currentAssignmentInclude,
        salaryRecords: { where: { validTo: null }, take: 1, orderBy: { validFrom: 'desc' } },
      },
      take: 10_000,
    });
    const wide = (code: Parameters<AuthUser['can']>[0]) => user.can(code, 'company');
    const showId = wide('field:national-id:view');
    const showSalary = wide('field:salary:view');

    const wb = new ExcelJS.Workbook();
    wb.creator = 'İKYS';
    const ws = wb.addWorksheet('Personel');
    ws.columns = [
      { header: 'Sicil No', key: 'no', width: 10 },
      { header: 'Ad', key: 'first', width: 16 },
      { header: 'Soyad', key: 'last', width: 16 },
      ...(showId ? [{ header: 'Kimlik No', key: 'nid', width: 14 }] : []),
      { header: 'Cinsiyet', key: 'gender', width: 9 },
      { header: 'Doğum Tarihi', key: 'birth', width: 12 },
      { header: 'Şube', key: 'branch', width: 18 },
      { header: 'Birim', key: 'unit', width: 22 },
      { header: 'Pozisyon', key: 'pos', width: 22 },
      { header: 'Yönetici', key: 'mgr', width: 20 },
      { header: 'İşe Giriş', key: 'hire', width: 12 },
      { header: 'Çalışma Şekli', key: 'type', width: 14 },
      { header: 'Durum', key: 'status', width: 10 },
      { header: 'Telefon', key: 'phone', width: 15 },
      { header: 'İş E-postası', key: 'email', width: 28 },
      ...(showSalary ? [{ header: 'Brüt Maaş (TL)', key: 'salary', width: 14, style: { numFmt: '#,##0.00' } }] : []),
    ];
    ws.getRow(1).font = { bold: true };
    ws.views = [{ state: 'frozen', ySplit: 1 }];
    for (const e of rows) {
      const a = e.assignments[0];
      ws.addRow({
        no: e.employeeNo,
        first: e.firstName,
        last: e.lastName,
        nid: showId ? this.crypto.decrypt(e.nationalIdEnc) : undefined,
        gender: GENDERS[e.gender],
        birth: formatDateTr(e.birthDate),
        branch: a?.branch.name,
        unit: a?.orgUnit.name,
        pos: a?.position.title,
        mgr: a?.manager ? `${a.manager.firstName} ${a.manager.lastName}` : '',
        hire: formatDateTr(e.hireDate),
        type: EMPLOYMENT_TYPES[e.employmentType],
        status: EMPLOYEE_STATUSES[e.status],
        phone: e.phone,
        email: e.workEmail,
        salary: showSalary && e.salaryRecords[0] ? Number(this.crypto.decrypt(e.salaryRecords[0].grossAmountEnc)) : undefined,
      });
    }
    ws.autoFilter = { from: 'A1', to: { row: 1, column: ws.columnCount } };
    await this.prisma.audit('EXPORT', 'Employee', null, { after: { count: rows.length, filters: q, sensitive: { nationalId: showId, salary: showSalary } } });
    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  async template(): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Personel');
    ws.columns = IMPORT_COLUMNS.map((c) => ({ header: c.header, key: c.key, width: Math.max(14, c.header.length + 4) }));
    ws.getRow(1).font = { bold: true };
    ws.addRow({
      firstName: 'Ayşe', lastName: 'Yılmaz', identityType: 'T.C. Kimlik No', nationalId: '10000000146', birthDate: '15.04.1990',
      birthPlace: 'Ankara', gender: 'Kadın', phone: '05321234567', workEmail: 'ayse.yilmaz@ornek.com.tr', hireDate: '01.02.2026',
      employmentType: 'Tam zamanlı', branchCode: 'IST', orgUnitCode: 'IK', positionCode: 'IK-UZM', grossSalary: 45000,
    });
    const help = wb.addWorksheet('Açıklamalar');
    help.columns = [{ header: 'Kolon', key: 'h', width: 22 }, { header: 'Açıklama', key: 'n', width: 70 }];
    IMPORT_COLUMNS.forEach((c) => help.addRow({ h: c.header, n: 'note' in c ? c.note : '' }));
    help.addRow({ h: '', n: '* ile işaretli kolonlar zorunludur. Kodlar Organizasyon ekranındaki kodlarla aynı olmalıdır.' });
    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  /** Dosyayı satır satır doğrular ve geçerli satırları kaydeder. Hatalar satır bazında raporlanır. */
  async processImport(jobId: string, file: Buffer, user: AuthUser) {
    await this.prisma.raw.importJob.update({ where: { id: jobId }, data: { status: 'PROCESSING', startedAt: new Date() } });
    const errors: ImportError[] = [];
    let total = 0;
    let success = 0;
    try {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(file as any);
      const ws = wb.worksheets[0];
      if (!ws) throw new Error('Dosyada sayfa bulunamadı');
      const headerRow = ws.getRow(1);
      const colIndex = new Map<string, number>();
      headerRow.eachCell((cell, col) => {
        const h = cellText(cell.value).replace('*', '').trim().toLocaleLowerCase('tr');
        const def = IMPORT_COLUMNS.find((c) => c.header.replace('*', '').toLocaleLowerCase('tr') === h);
        if (def) colIndex.set(def.key, col);
      });
      const missing = IMPORT_COLUMNS.filter((c) => c.header.endsWith('*') && !colIndex.has(c.key));
      if (missing.length) throw new Error(`Zorunlu kolonlar eksik: ${missing.map((m) => m.header).join(', ')}`);

      const company = await this.prisma.db.company.findFirst({ orderBy: { createdAt: 'asc' } });
      if (!company) throw new Error('Önce şirket tanımlayın');
      const [branches, units, positions] = await Promise.all([
        this.prisma.db.branch.findMany({ where: { companyId: company.id } }),
        this.prisma.db.orgUnit.findMany({ where: { companyId: company.id } }),
        this.prisma.db.position.findMany({ where: { companyId: company.id } }),
      ]);
      const byCode = <T extends { code: string }>(l: T[]) => new Map(l.map((x) => [x.code.toLocaleUpperCase('tr'), x]));
      const branchBy = byCode(branches);
      const unitBy = byCode(units);
      const posBy = byCode(positions);
      const canSalary = user.can('field:salary:update');

      for (let r = 2; r <= ws.rowCount; r++) {
        const row = ws.getRow(r);
        const get = (k: (typeof IMPORT_COLUMNS)[number]['key']) => (colIndex.has(k) ? cellText(row.getCell(colIndex.get(k)!).value) : '');
        if (!get('firstName') && !get('lastName') && !get('nationalId')) continue;
        total++;
        const rowErrors: ImportError[] = [];
        const date = (k: 'birthDate' | 'hireDate') => {
          const d = parseDateTr(get(k));
          if (!d) rowErrors.push({ row: r, field: k, message: `${k === 'birthDate' ? 'Doğum tarihi' : 'İşe giriş tarihi'} GG.AA.YYYY olmalı` });
          return d;
        };
        const branch = branchBy.get(get('branchCode').toLocaleUpperCase('tr'));
        const unit = unitBy.get(get('orgUnitCode').toLocaleUpperCase('tr'));
        const pos = posBy.get(get('positionCode').toLocaleUpperCase('tr'));
        if (!branch) rowErrors.push({ row: r, field: 'branchCode', message: `Şube kodu bulunamadı: ${get('branchCode')}` });
        if (!unit) rowErrors.push({ row: r, field: 'orgUnitCode', message: `Birim kodu bulunamadı: ${get('orgUnitCode')}` });
        if (!pos) rowErrors.push({ row: r, field: 'positionCode', message: `Pozisyon kodu bulunamadı: ${get('positionCode')}` });
        let managerEmployeeId: string | undefined;
        if (get('managerEmployeeNo')) {
          const m = await this.prisma.db.employee.findFirst({ where: { employeeNo: get('managerEmployeeNo') } });
          if (!m) rowErrors.push({ row: r, field: 'managerEmployeeNo', message: 'Yönetici sicil no bulunamadı' });
          managerEmployeeId = m?.id;
        }
        const birthDate = date('birthDate');
        const hireDate = date('hireDate');
        const salary = get('grossSalary') && canSalary ? Number(get('grossSalary').replace(/\./g, '').replace(',', '.')) : undefined;
        if (rowErrors.length) {
          errors.push(...rowErrors);
          continue;
        }
        const parsed = createEmployeeSchema.safeParse({
          employeeNo: get('employeeNo') || undefined,
          firstName: get('firstName'),
          lastName: get('lastName'),
          identityType: ID_BY_LABEL[get('identityType').toLocaleLowerCase('tr')] ?? 'TCKN',
          nationalId: get('nationalId'),
          birthDate,
          birthPlace: get('birthPlace') || null,
          gender: GENDER_BY_LABEL[get('gender').toLocaleLowerCase('tr')],
          phone: get('phone') || null,
          workEmail: get('workEmail') || null,
          hireDate,
          employmentType: TYPE_BY_LABEL[get('employmentType').toLocaleLowerCase('tr')],
          assignment: { companyId: company.id, branchId: branch!.id, orgUnitId: unit!.id, positionId: pos!.id, managerEmployeeId, validFrom: hireDate },
          salary: salary ? { grossAmount: salary, validFrom: hireDate } : undefined,
          createUserAccount: false,
        });
        if (!parsed.success) {
          errors.push(...parsed.error.issues.map((i) => ({ row: r, field: i.path.join('.'), message: i.message })));
          continue;
        }
        try {
          await this.employees.create(user, parsed.data);
          success++;
        } catch (e: any) {
          errors.push({ row: r, message: e?.response?.message ?? e?.message ?? 'Kaydedilemedi' });
        }
      }
      await this.prisma.raw.importJob.update({
        where: { id: jobId },
        data: { status: 'COMPLETED', totalRows: total, successRows: success, errorReport: errors as any, finishedAt: new Date() },
      });
      await this.prisma.audit('IMPORT', 'Employee', jobId, { after: { total, success, errors: errors.length }, userId: user.id });
    } catch (e: any) {
      this.logger.error(e?.stack ?? e);
      await this.prisma.raw.importJob.update({
        where: { id: jobId },
        data: { status: 'FAILED', totalRows: total, successRows: success, errorReport: [...errors, { row: 0, message: e?.message ?? 'Dosya okunamadı' }] as any, finishedAt: new Date() },
      });
    }
  }
}
