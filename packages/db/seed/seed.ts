/**
 * Demo/başlangıç verisi: 1 şirket, 2 şube, 5 departman, 30 personel, 5 rol bazlı demo kullanıcı.
 * Çalıştırma: pnpm db:seed   (veritabanı boşsa veri yükler; doluysa hiçbir şey yapmaz)
 */
import { DEFAULT_ROLE_GRANTS, PERMISSIONS, SYSTEM_ROLES, type SystemRole } from '@iks/shared';
import * as argon2 from 'argon2';
import { DEFAULT_TENANT_ID, FieldCrypto, PrismaClient } from '../src';

const prisma = new PrismaClient();
const crypto = FieldCrypto.fromEnv();
export const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD ?? 'Demo12345!';

// Deterministik sözde-rastgele üretici (her çalıştırmada aynı veri)
let state = 20260101;
const rand = () => ((state = (state * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T>(arr: readonly T[]) => arr[Math.floor(rand() * arr.length)];
const int = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
const date = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));

/** Algoritmaya uygun (test amaçlı) T.C. kimlik numarası üretir. */
export function makeTckn(seed9: string): string {
  const d = seed9.split('').map(Number);
  const odd = d[0] + d[2] + d[4] + d[6] + d[8];
  const even = d[1] + d[3] + d[5] + d[7];
  const d10 = (((odd * 7 - even) % 10) + 10) % 10;
  const d11 = (d.reduce((a, b) => a + b, 0) + d10) % 10;
  return `${seed9}${d10}${d11}`;
}

/** Geçerli (mod 97) test IBAN'ı üretir. */
export function makeIban(bankCode: string, account: string): string {
  const bban = `${bankCode}0${account.padStart(16, '0')}`;
  const numeric = `${bban}2927` + '00'; // T=29 R=27
  let rem = 0;
  for (const ch of numeric) rem = (rem * 10 + Number(ch)) % 97;
  const check = String(98 - rem).padStart(2, '0');
  return `TR${check}${bban}`;
}

const MALE = ['Ahmet', 'Mehmet', 'Mustafa', 'Ali', 'Hüseyin', 'Emre', 'Burak', 'Can', 'Oğuz', 'Serkan', 'Kerem', 'Uğur', 'İbrahim', 'Çağlar', 'Barış'];
const FEMALE = ['Ayşe', 'Fatma', 'Zeynep', 'Elif', 'Merve', 'Esra', 'Gül', 'Şeyma', 'Özlem', 'Derya', 'İrem', 'Büşra', 'Ceren', 'Ebru', 'Selin'];
const LAST = ['Yılmaz', 'Kaya', 'Demir', 'Şahin', 'Çelik', 'Yıldız', 'Yıldırım', 'Öztürk', 'Aydın', 'Özdemir', 'Arslan', 'Doğan', 'Kılıç', 'Aslan', 'Çetin', 'Kara', 'Koç', 'Kurt', 'Özkan', 'Şimşek', 'Güneş', 'Erdoğan', 'Akın', 'Uçar'];
const CITIES = ['İstanbul', 'Ankara', 'İzmir', 'Bursa', 'Konya', 'Eskişehir', 'Trabzon', 'Antalya', 'Kayseri', 'Samsun'];
const BANKS = [
  { name: 'Ziraat Bankası', code: '00010' },
  { name: 'Türkiye İş Bankası', code: '00064' },
  { name: 'Garanti BBVA', code: '00062' },
  { name: 'Akbank', code: '00046' },
  { name: 'Yapı Kredi', code: '00067' },
];
const SCHOOLS = ['Orta Doğu Teknik Üniversitesi', 'İstanbul Teknik Üniversitesi', 'Hacettepe Üniversitesi', 'Ege Üniversitesi', 'Marmara Üniversitesi', 'Anadolu Üniversitesi'];

/** E-posta için Türkçe karakterleri sadeleştirir. */
const slug = (s: string) =>
  s.toLocaleLowerCase('tr').replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u').replace(/[^a-z]/g, '');

async function main() {
  if (await prisma.tenant.findUnique({ where: { id: DEFAULT_TENANT_ID } })) {
    console.log('Veritabanında veri var, seed atlandı. Sıfırlamak için: pnpm db:reset');
    return;
  }
  console.log('Seed başlıyor...');
  const passwordHash = await argon2.hash(DEMO_PASSWORD, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });

  await prisma.tenant.create({ data: { id: DEFAULT_TENANT_ID, name: 'Örnek Teknoloji A.Ş.', slug: 'ornek' } });

  // ---- Yetkiler ve roller ----
  for (const [code, description] of Object.entries(PERMISSIONS)) {
    const parts = code.split(':');
    await prisma.permission.create({ data: { code, description, module: parts.slice(0, -1).join(':'), action: parts.at(-1)! } });
  }
  const perms = new Map((await prisma.permission.findMany()).map((p) => [p.code, p.id]));
  const roles = {} as Record<SystemRole, string>;
  for (const code of Object.keys(SYSTEM_ROLES) as SystemRole[]) {
    const def = DEFAULT_ROLE_GRANTS[code];
    const role = await prisma.role.create({ data: { code, name: def.name, description: def.description, isSystem: true } });
    roles[code] = role.id;
    await prisma.rolePermission.createMany({ data: def.grants.map(([p, scope]) => ({ roleId: role.id, permissionId: perms.get(p)!, scope })) });
  }

  // ---- Organizasyon ----
  const company = await prisma.company.create({
    data: {
      title: 'Örnek Teknoloji Anonim Şirketi', shortName: 'Örnek Teknoloji', taxOffice: 'Kozyatağı', taxNumber: '1234567890',
      mersisNo: '0123456789000015', sgkWorkplaceNo: '1.1234.01.01.1234567.034.01.12', address: 'Atatürk Mah. Ertuğrul Gazi Sok. No:1 Ataşehir/İstanbul',
      phone: '02161234567', email: 'info@ornek.com.tr',
    },
  });
  const ist = await prisma.branch.create({ data: { companyId: company.id, name: 'İstanbul Genel Merkez', code: 'IST', city: 'İstanbul', district: 'Ataşehir', isHeadquarters: true } });
  const ank = await prisma.branch.create({ data: { companyId: company.id, name: 'Ankara Şube', code: 'ANK', city: 'Ankara', district: 'Çankaya' } });

  const ccDefs = [
    ['CC-100', 'İnsan Kaynakları'], ['CC-200', 'Bilgi Teknolojileri'], ['CC-300', 'Finans'], ['CC-400', 'Satış ve Pazarlama'], ['CC-500', 'Operasyon'],
  ] as const;
  const cc: Record<string, string> = {};
  for (const [code, name] of ccDefs) cc[code] = (await prisma.costCenter.create({ data: { companyId: company.id, code, name } })).id;

  const unit = (code: string, name: string, cost: string, branchId: string, sortOrder: number, parentId?: string, type: 'DEPARTMENT' | 'UNIT' = 'DEPARTMENT') =>
    prisma.orgUnit.create({ data: { companyId: company.id, branchId, code, name, costCenterId: cc[cost], sortOrder, parentId, type } });
  const IK = await unit('IK', 'İnsan Kaynakları', 'CC-100', ist.id, 0);
  const BT = await unit('BT', 'Bilgi Teknolojileri', 'CC-200', ist.id, 1);
  const FIN = await unit('FIN', 'Finans', 'CC-300', ist.id, 2);
  const SAT = await unit('SAT', 'Satış ve Pazarlama', 'CC-400', ist.id, 3);
  const OPS = await unit('OPS', 'Operasyon', 'CC-500', ank.id, 4);
  const YZL = await unit('BT-YZL', 'Yazılım Geliştirme', 'CC-200', ist.id, 0, BT.id, 'UNIT');
  const SYS = await unit('BT-SYS', 'Sistem ve Destek', 'CC-200', ist.id, 1, BT.id, 'UNIT');
  const KUR = await unit('SAT-KUR', 'Kurumsal Satış', 'CC-400', ank.id, 0, SAT.id, 'UNIT');

  const posDefs = [
    ['IK-MUD', 'İnsan Kaynakları Müdürü', 3], ['IK-UZM', 'İnsan Kaynakları Uzmanı', 5],
    ['BT-MUD', 'Bilgi Teknolojileri Müdürü', 3], ['YZL-GEL', 'Yazılım Geliştirici', 5], ['SYS-UZM', 'Sistem Uzmanı', 5],
    ['FIN-MUD', 'Finans Müdürü', 3], ['MUH-UZM', 'Muhasebe Uzmanı', 5],
    ['SAT-MUD', 'Satış ve Pazarlama Müdürü', 3], ['SAT-TEM', 'Satış Temsilcisi', 6],
    ['OPS-MUD', 'Operasyon Müdürü', 3], ['OPS-TEK', 'Operasyon Teknisyeni', 6], ['STJ', 'Stajyer', 9],
  ] as const;
  const pos: Record<string, string> = {};
  for (const [code, title, level] of posDefs) pos[code] = (await prisma.position.create({ data: { companyId: company.id, code, title, level } })).id;

  // [birim, pozisyon, kadro, şube]
  const plan: [typeof IK, string, number, typeof ist][] = [
    [IK, 'IK-MUD', 1, ist], [IK, 'IK-UZM', 3, ist],
    [BT, 'BT-MUD', 1, ist], [YZL, 'YZL-GEL', 6, ist], [SYS, 'SYS-UZM', 3, ist], [YZL, 'STJ', 2, ist],
    [FIN, 'FIN-MUD', 1, ist], [FIN, 'MUH-UZM', 3, ist],
    [SAT, 'SAT-MUD', 1, ist], [KUR, 'SAT-TEM', 5, ank],
    [OPS, 'OPS-MUD', 1, ank], [OPS, 'OPS-TEK', 5, ank],
  ];
  for (const [u, p, n] of plan) await prisma.headcountSlot.create({ data: { orgUnitId: u.id, positionId: pos[p], plannedCount: n, validFrom: date(2026, 1, 1) } });

  // ---- Personel ----
  // Her satır: [birim, pozisyon, şube, adet]; ilk satırlar müdürler (yönetici atamaları için)
  const staff: [typeof IK, string, typeof ist, number, number][] = [
    [IK, 'IK-MUD', ist, 1, 55000], [BT, 'BT-MUD', ist, 1, 70000], [FIN, 'FIN-MUD', ist, 1, 62000], [SAT, 'SAT-MUD', ist, 1, 60000], [OPS, 'OPS-MUD', ank, 1, 52000],
    [IK, 'IK-UZM', ist, 3, 38000], [YZL, 'YZL-GEL', ist, 6, 48000], [SYS, 'SYS-UZM', ist, 2, 42000], [YZL, 'STJ', ist, 1, 22104.67],
    [FIN, 'MUH-UZM', ist, 3, 36000], [KUR, 'SAT-TEM', ank, 5, 34000], [OPS, 'OPS-TEK', ank, 5, 30000],
  ];
  const managers = new Map<string, string>(); // birim id → müdür employee id
  let n = 0;
  const created: { id: string; email: string; unitCode: string; posCode: string }[] = [];
  for (const [u, p, br, count, baseSalary] of staff) {
    for (let i = 0; i < count; i++) {
      n++;
      const female = rand() < 0.45;
      const firstName = female ? pick(FEMALE) : pick(MALE);
      const lastName = pick(LAST);
      const birthDate = date(int(1972, 2004), int(1, 12), int(1, 28));
      const hireDate = p === 'STJ' ? date(2026, 9, 1) : date(int(2010, 2025), int(1, 12), int(1, 28));
      const tckn = makeTckn(`${int(1, 9)}${String(10000000 + n * 7919 + int(0, 999)).slice(-8)}`);
      const workEmail = `${slug(firstName)}.${slug(lastName)}${n}@ornek.com.tr`;
      const employeeNo = String(n).padStart(6, '0');
      const married = rand() < 0.55;
      const e = await prisma.employee.create({
        data: {
          employeeNo, firstName, lastName, identityType: 'TCKN',
          nationalIdEnc: crypto.encrypt(tckn), nationalIdHash: crypto.blindIndex(tckn),
          birthDate, birthPlace: pick(CITIES), gender: female ? 'FEMALE' : 'MALE', maritalStatus: married ? 'MARRIED' : 'SINGLE',
          nationality: 'TR', bloodTypeEnc: crypto.encrypt(pick(['A_POS', 'B_POS', 'O_POS', 'AB_POS', 'A_NEG', 'O_NEG'])),
          phone: `05${int(30, 55)}${String(int(1000000, 9999999))}`, workEmail, personalEmail: `${slug(firstName)}${int(10, 99)}@eposta.com`,
          addressEnc: crypto.encrypt(`${pick(['Cumhuriyet', 'Atatürk', 'Fatih', 'Yeni', 'Barış'])} Mah. No:${int(1, 120)} ${br.city}`),
          city: br.city, district: br.district, sgkNoEnc: crypto.encrypt(tckn),
          hireDate, seniorityStartDate: hireDate, employmentType: p === 'STJ' ? 'INTERN' : 'FULL_TIME',
          militaryStatus: female ? 'NOT_APPLICABLE' : pick(['DONE', 'DONE', 'EXEMPT']),
          disabilityDegreeEnc: n === 17 ? crypto.encrypt('40') : null,
        },
      });
      const managerId = p.endsWith('-MUD') ? undefined : managers.get(u.id) ?? managers.get(u.parentId ?? '');
      // İki personelde görev değişikliği tarihçesi
      if (n === 8 || n === 14) {
        await prisma.employmentAssignment.create({
          data: { employeeId: e.id, companyId: company.id, branchId: br.id, orgUnitId: u.id, positionId: pos[p === 'YZL-GEL' ? 'STJ' : p], managerEmployeeId: managerId,
            costCenterId: u.costCenterId, validFrom: hireDate, validTo: date(2024, 12, 31), changeReason: 'İşe giriş' },
        });
        await prisma.employmentAssignment.create({
          data: { employeeId: e.id, companyId: company.id, branchId: br.id, orgUnitId: u.id, positionId: pos[p], managerEmployeeId: managerId,
            costCenterId: u.costCenterId, validFrom: date(2025, 1, 1), changeReason: 'Terfi' },
        });
      } else {
        await prisma.employmentAssignment.create({
          data: { employeeId: e.id, companyId: company.id, branchId: br.id, orgUnitId: u.id, positionId: pos[p], managerEmployeeId: managerId,
            costCenterId: u.costCenterId, validFrom: hireDate, changeReason: 'İşe giriş' },
        });
      }
      if (p.endsWith('-MUD')) {
        managers.set(u.id, e.id);
        await prisma.orgUnit.update({ where: { id: u.id }, data: { managerEmployeeId: e.id } });
        for (const child of [YZL, SYS, KUR]) if (child.parentId === u.id) managers.set(child.id, e.id);
      }
      // Maaş tarihçesi: bir önceki yıl + güncel
      const gross = baseSalary + int(0, 8) * 1000;
      if (hireDate < date(2025, 1, 1)) {
        await prisma.salaryRecord.create({ data: { employeeId: e.id, grossAmountEnc: crypto.encrypt(String(Math.round(gross * 0.75))), validFrom: hireDate, validTo: date(2025, 12, 31), reason: 'İşe giriş' } });
        await prisma.salaryRecord.create({ data: { employeeId: e.id, grossAmountEnc: crypto.encrypt(String(gross)), validFrom: date(2026, 1, 1), reason: 'Yıllık zam' } });
      } else {
        await prisma.salaryRecord.create({ data: { employeeId: e.id, grossAmountEnc: crypto.encrypt(String(gross)), validFrom: hireDate, reason: 'İşe giriş' } });
      }
      const bank = pick(BANKS);
      const iban = makeIban(bank.code, String(int(10000000, 99999999)) + String(n).padStart(8, '0'));
      await prisma.bankAccount.create({ data: { employeeId: e.id, bankName: bank.name, ibanEnc: crypto.encrypt(iban), ibanHash: crypto.blindIndex(iban), ibanLast4: iban.slice(-4) } });
      await prisma.education.create({ data: { employeeId: e.id, level: p === 'OPS-TEK' ? 'HIGH_SCHOOL' : pick(['BACHELOR', 'BACHELOR', 'MASTER', 'ASSOCIATE']), school: p === 'OPS-TEK' ? 'Ankara Endüstri Meslek Lisesi' : pick(SCHOOLS), department: pick(['Bilgisayar Mühendisliği', 'İşletme', 'İktisat', 'Endüstri Mühendisliği', 'Psikoloji']), graduationYear: birthDate.getUTCFullYear() + 22 } });
      await prisma.emergencyContact.create({ data: { employeeId: e.id, fullName: `${pick([...MALE, ...FEMALE])} ${lastName}`, relation: married ? 'Eşi' : pick(['Annesi', 'Babası', 'Kardeşi']), phone: `05${int(30, 55)}${String(int(1000000, 9999999))}` } });
      if (rand() < 0.5) await prisma.employeeLanguage.create({ data: { employeeId: e.id, language: 'İngilizce', level: pick(['B1', 'B2', 'C1']) } });
      if (married) {
        await prisma.familyMember.create({ data: { employeeId: e.id, relation: 'SPOUSE', fullName: `${female ? pick(MALE) : pick(FEMALE)} ${lastName}`, gender: female ? 'MALE' : 'FEMALE', birthDate: date(birthDate.getUTCFullYear() + int(-3, 3), int(1, 12), int(1, 28)), isWorking: rand() < 0.6, hasHealthInsurance: true } });
        if (rand() < 0.6) await prisma.familyMember.create({ data: { employeeId: e.id, relation: 'CHILD', fullName: `${pick([...MALE, ...FEMALE])} ${lastName}`, birthDate: date(int(2010, 2023), int(1, 12), int(1, 28)), isDependent: true, hasHealthInsurance: true } });
      }
      if (p === 'OPS-TEK' || p === 'SAT-TEM') {
        await prisma.drivingLicense.create({ data: { employeeId: e.id, classes: ['B'], issueDate: date(birthDate.getUTCFullYear() + 19, 6, 1), expiryDate: date(2030 + int(0, 5), 6, 1) } });
      }
      if (p === 'SYS-UZM') {
        await prisma.certification.create({ data: { employeeId: e.id, name: 'ISO 27001 Baş Denetçi', issuer: 'TSE', issueDate: date(2024, 3, 1), expiryDate: date(2027, 3, 1) } });
      }
      created.push({ id: e.id, email: workEmail, unitCode: u.code, posCode: p });
    }
  }
  await prisma.$executeRawUnsafe(`SELECT setval('employee_no_seq', ${n})`);

  // ---- Demo kullanıcılar ----
  const byPos = (code: string) => created.find((c) => c.posCode === code)!;
  const demo: { email: string; role: SystemRole; employeeId?: string }[] = [
    { email: 'admin@ornek.com.tr', role: 'SUPER_ADMIN' },
    { email: 'ik.yonetici@ornek.com.tr', role: 'HR_MANAGER', employeeId: byPos('IK-MUD').id },
    { email: 'ik.uzman@ornek.com.tr', role: 'HR_SPECIALIST', employeeId: byPos('IK-UZM').id },
    { email: 'bt.yonetici@ornek.com.tr', role: 'DEPARTMENT_MANAGER', employeeId: byPos('BT-MUD').id },
    { email: 'calisan@ornek.com.tr', role: 'EMPLOYEE', employeeId: byPos('YZL-GEL').id },
  ];
  for (const d of demo) {
    const user = await prisma.user.create({ data: { email: d.email, passwordHash, employeeId: d.employeeId ?? null } });
    const roleIds = new Set([roles[d.role]]);
    if (d.employeeId) roleIds.add(roles.EMPLOYEE); // her personel self-servis rolüne de sahip
    await prisma.userRole.createMany({ data: [...roleIds].map((roleId) => ({ userId: user.id, roleId })) });
  }

  console.log(`Seed tamamlandı: ${n} personel, ${demo.length} demo kullanıcı (şifre: ${DEMO_PASSWORD})`);
}

if (require.main === module) {
  main()
    .catch((e) => {
      console.error(e);
      process.exit(1);
    })
    .finally(() => prisma.$disconnect());
}
