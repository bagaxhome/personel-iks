import type { NestExpressApplication } from '@nestjs/platform-express';
import ExcelJS from 'exceljs';
import { api, createApp, login, USERS } from './helpers';

const VALID_TCKN = '10000000146';

describe('Personel ve yetkilendirme (e2e)', () => {
  let app: NestExpressApplication;
  let hr: ReturnType<typeof api>;
  let specialist: ReturnType<typeof api>;
  let manager: ReturnType<typeof api>;
  let employee: ReturnType<typeof api>;
  let refs: { companyId: string; branchId: string; orgUnitId: string; positionId: string; hrUnitId: string };

  beforeAll(async () => {
    app = await createApp();
    hr = api(app, (await login(app, USERS.hr)).token);
    specialist = api(app, (await login(app, USERS.specialist)).token);
    manager = api(app, (await login(app, USERS.manager)).token);
    employee = api(app, (await login(app, USERS.employee)).token);
    const [company] = (await hr.get('/api/companies')).body;
    const branches = (await hr.get('/api/branches?q=IST')).body.items;
    const units = (await hr.get('/api/org-units')).body;
    const positions = (await hr.get('/api/positions?q=YZL-GEL')).body.items;
    refs = {
      companyId: company.id,
      branchId: branches[0].id,
      orgUnitId: units.find((u: any) => u.code === 'BT-YZL').id,
      hrUnitId: units.find((u: any) => u.code === 'IK').id,
      positionId: positions[0].id,
    };
  });
  afterAll(async () => app.close());

  const newEmployee = (over: Record<string, unknown> = {}) => ({
    firstName: 'Deniz',
    lastName: 'Ünal',
    nationalId: VALID_TCKN,
    birthDate: '1992-05-10',
    gender: 'FEMALE',
    hireDate: '2026-11-01',
    employmentType: 'FULL_TIME',
    workEmail: 'deniz.unal@ornek.com.tr',
    phone: '05551234567',
    assignment: { companyId: refs.companyId, branchId: refs.branchId, orgUnitId: refs.orgUnitId, positionId: refs.positionId, validFrom: '2026-11-01' },
    salary: { grossAmount: 50000, validFrom: '2026-11-01' },
    ...over,
  });

  describe('kapsam (scope)', () => {
    it('İK Yöneticisi tüm personeli, departman yöneticisi kendi ekibini, çalışan yalnızca kendini görür', async () => {
      const all = (await hr.get('/api/employees?pageSize=200')).body.total;
      const team = (await manager.get('/api/employees?pageSize=200')).body;
      const self = (await employee.get('/api/employees?pageSize=200')).body;
      expect(all).toBeGreaterThanOrEqual(30);
      expect(team.total).toBe(10); // BT müdürü + Yazılım (alt birim) + Sistem (alt birim) + stajyer
      expect(team.items.every((e: any) => ['Bilgi Teknolojileri', 'Yazılım Geliştirme', 'Sistem ve Destek'].includes(e.orgUnit.name))).toBe(true);
      expect(self.total).toBe(1);
    });

    it('yönetici ekibi dışındaki birine erişemez', async () => {
      const outsider = (await hr.get('/api/employees?orgUnitId=' + refs.hrUnitId)).body.items[0];
      await manager.get(`/api/employees/${outsider.id}`).expect(403);
      await employee.get(`/api/employees/${outsider.id}`).expect(403);
    });

    it('çalışan personel oluşturamaz, yönetici düzenleyemez', async () => {
      await employee.post('/api/employees', newEmployee()).expect(403);
      const someone = (await manager.get('/api/employees?pageSize=1')).body.items[0];
      await manager.patch(`/api/employees/${someone.id}`, { phone: '05550000000' }).expect(403);
    });
  });

  describe('hassas alanlar', () => {
    it('İK Uzmanı maaşı göremez; maaş geçmişi 403', async () => {
      const e = (await hr.get('/api/employees?orgUnitId=' + refs.orgUnitId)).body.items[0];
      const asSpecialist = (await specialist.get(`/api/employees/${e.id}`)).body;
      expect(asSpecialist.currentSalary).toBeNull();
      expect(asSpecialist.fieldAccess.salary).toBe(false);
      await specialist.get(`/api/employees/${e.id}/salaries`).expect(403);
      const asHr = (await hr.get(`/api/employees/${e.id}`)).body;
      expect(asHr.currentSalary.grossAmount).toBeGreaterThan(0);
    });

    it('departman yöneticisi ekibinin TC ve IBAN bilgisini maskeli görür', async () => {
      const member = (await manager.get('/api/employees?pageSize=5')).body.items.find((x: any) => x.position.title === 'Yazılım Geliştirici');
      const d = (await manager.get(`/api/employees/${member.id}`)).body;
      expect(d.nationalId).toMatch(/^\*{7}\d{4}$/);
      expect(d.currentSalary).toBeNull();
      expect(d.bankAccounts[0].iban).toMatch(/\*\*\*\*/);
      expect(d.healthNotes).toBeNull();
    });

    it('çalışan kendi bilgilerini (maaş dahil) açık görür', async () => {
      const me = (await employee.get('/api/employees')).body.items[0];
      const d = (await employee.get(`/api/employees/${me.id}`)).body;
      expect(d.nationalId).toMatch(/^\d{11}$/);
      expect(d.currentSalary.grossAmount).toBeGreaterThan(0);
    });

    it('TC kimlik no veritabanında şifreli, blind index ile aranabilir', async () => {
      const e = (await hr.get('/api/employees?pageSize=1&sort=employeeNo')).body.items[0];
      const d = (await hr.get(`/api/employees/${e.id}`)).body;
      const found = (await hr.get(`/api/employees?nationalId=${d.nationalId}`)).body;
      expect(found.total).toBe(1);
      expect(found.items[0].id).toBe(e.id);
    });
  });

  describe('oluşturma, güncelleme, tarihçe', () => {
    let id: string;

    it('geçersiz TCKN ve IBAN reddedilir', async () => {
      const bad = await hr.post('/api/employees', newEmployee({ nationalId: '12345678901' })).expect(400);
      expect(bad.body.errors[0]).toMatchObject({ path: 'nationalId', message: 'Geçersiz T.C. Kimlik Numarası' });
    });

    it('personel oluşturur: otomatik sicil no, birim yöneticisi varsayılan yönetici, self-servis hesabı', async () => {
      const res = await hr.post('/api/employees', newEmployee()).expect(201);
      id = res.body.id;
      expect(res.body.employeeNo).toMatch(/^\d{6}$/);
      expect(res.body.userAccount.temporaryPassword).toBeDefined();
      const d = (await hr.get(`/api/employees/${id}`)).body;
      expect(d.currentAssignment.manager).not.toBeNull();
      expect(d.currentSalary.grossAmount).toBe(50000);
      // yeni çalışan BT yöneticisinin ekibinde
      await manager.get(`/api/employees/${id}`).expect(200);
    });

    it('aynı kimlik numarasıyla ikinci kayıt 409', async () => {
      await hr.post('/api/employees', newEmployee({ workEmail: 'baska@ornek.com.tr' })).expect(409);
    });

    it('İK Uzmanı maaşlı personel oluşturamaz', async () => {
      await specialist.post('/api/employees', newEmployee({ nationalId: '11111111110', workEmail: 'x@ornek.com.tr' })).expect(403);
    });

    it('güncelleme audit log’a eski/yeni değerle yazılır', async () => {
      await hr.patch(`/api/employees/${id}`, { phone: '05559998877', lastName: 'Ünal Kaya' }).expect(200);
      const logs = (await hr.get(`/api/audit-logs?entity=Employee&entityId=${id}&action=UPDATE`)).body.items;
      expect(logs[0].before).toMatchObject({ phone: '05551234567', lastName: 'Ünal' });
      expect(logs[0].after).toMatchObject({ phone: '05559998877', lastName: 'Ünal Kaya' });
      expect(logs[0].user.email).toBe(USERS.hr);
    });

    it('şifreli alan değişikliği audit log’da açık değer içermez', async () => {
      await hr.patch(`/api/employees/${id}`, { address: 'Gizli Sokak No:5' }).expect(200);
      const log = (await hr.get(`/api/audit-logs?entity=Employee&entityId=${id}&action=UPDATE`)).body.items[0];
      expect(JSON.stringify(log)).not.toContain('Gizli Sokak');
      expect(log.after.addressEnc).toBe('[şifreli — değişti]');
    });

    it('görev değişikliği önceki atamayı kapatır ve tarihçe oluşturur', async () => {
      const positions = (await hr.get('/api/positions?q=SYS-UZM')).body.items;
      const units = (await hr.get('/api/org-units')).body;
      await hr
        .post(`/api/employees/${id}/assignments`, {
          ...newEmployee().assignment,
          orgUnitId: units.find((u: any) => u.code === 'BT-SYS').id,
          positionId: positions[0].id,
          validFrom: '2026-12-01',
          changeReason: 'Birim değişikliği',
        })
        .expect(201);
      const history = (await hr.get(`/api/employees/${id}/assignments`)).body;
      expect(history).toHaveLength(2);
      expect(history[1].validTo).toBe('2026-11-30T00:00:00.000Z');
      expect(history[0].validTo).toBeNull();
      // geçmiş tarihli atama reddedilir
      await hr.post(`/api/employees/${id}/assignments`, { ...newEmployee().assignment, validFrom: '2026-10-01' }).expect(400);
    });

    it('maaş değişikliği tarihçeli tutulur', async () => {
      await hr.post(`/api/employees/${id}/salaries`, { grossAmount: 55000, validFrom: '2027-01-01', reason: 'Zam' }).expect(201);
      const s = (await hr.get(`/api/employees/${id}/salaries`)).body;
      expect(s.map((x: any) => x.grossAmount)).toEqual([55000, 50000]);
      expect(s[1].validTo).toBe('2026-12-31T00:00:00.000Z');
    });

    it('alt kayıtlar: IBAN doğrulamalı banka hesabı, aile bilgisi', async () => {
      await hr.post(`/api/employees/${id}/bank-accounts`, { bankName: 'Test', iban: 'TR330006100519786457841327' }).expect(400);
      const b = await hr.post(`/api/employees/${id}/bank-accounts`, { bankName: 'Akbank', iban: 'TR33 0006 1005 1978 6457 8413 26' }).expect(201);
      expect(b.body.iban).toBe('TR330006100519786457841326');
      await hr.post(`/api/employees/${id}/family-members`, { relation: 'CHILD', fullName: 'Ada Ünal', birthDate: '2020-01-01', isDependent: true }).expect(201);
      expect((await hr.get(`/api/employees/${id}/family-members`)).body).toHaveLength(1);
      await hr.get(`/api/employees/${id}/olmayan-kaynak`).expect(404);
    });

    it('işten çıkış: durum, atama kapanışı, kullanıcı pasif', async () => {
      await hr.post(`/api/employees/${id}/terminate`, { terminationDate: '2027-02-28', reason: 'İstifa' }).expect(200);
      const d = (await hr.get(`/api/employees/${id}`)).body;
      expect(d.status).toBe('TERMINATED');
      expect(d.currentAssignment).toBeNull();
      expect(d.user.isActive).toBe(false);
    });

    it('silme soft delete: listede görünmez, audit DELETE kaydı oluşur', async () => {
      await hr.delete(`/api/employees/${id}`).expect(204);
      await hr.get(`/api/employees/${id}`).expect(404);
      const logs = (await hr.get(`/api/audit-logs?entity=Employee&entityId=${id}&action=DELETE`)).body;
      expect(logs.total).toBe(1);
      // aynı kimlik numarası yeniden kullanılabilir (silinmiş kayıt çakışma sayılmaz)
      await hr.post('/api/employees', newEmployee({ workEmail: 'deniz2@ornek.com.tr' })).expect(201);
    });
  });

  describe('Excel', () => {
    it('dışa aktarma xlsx üretir', async () => {
      const res = await hr.get('/api/employees/export').buffer(true).parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      });
      expect(res.status).toBe(200);
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(res.body);
      const ws = wb.worksheets[0];
      expect(ws.getRow(1).getCell(1).value).toBe('Sicil No');
      expect(ws.rowCount).toBeGreaterThan(30);
    });

    it('çalışan dışa aktaramaz', async () => {
      await employee.get('/api/employees/export').expect(403);
    });

    it('içe aktarma: geçerli satırları kaydeder, hatalıları satır bazında raporlar', async () => {
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet('Personel');
      ws.addRow(['Ad*', 'Soyad*', 'Kimlik No*', 'Doğum Tarihi*', 'Cinsiyet*', 'İşe Giriş Tarihi*', 'Çalışma Şekli*', 'Şube Kodu*', 'Birim Kodu*', 'Pozisyon Kodu*', 'Brüt Maaş']);
      ws.addRow(['Hakan', 'Öztürk', '11111111110', '01.01.1990', 'Erkek', '01.12.2026', 'Tam zamanlı', 'IST', 'BT-YZL', 'YZL-GEL', '48.000,00']);
      ws.addRow(['Bozuk', 'Kayıt', '12345678901', '31.02.1990', 'Erkek', '01.12.2026', 'Tam zamanlı', 'IST', 'YOK', 'YZL-GEL', '']);
      const buf = Buffer.from(await wb.xlsx.writeBuffer());
      const res = await hr.post('/api/employees/import').attach('file', buf, 'personel.xlsx').expect(201);
      expect(res.body.status).toBe('COMPLETED');
      expect(res.body.totalRows).toBe(2);
      expect(res.body.successRows).toBe(1);
      const fields = res.body.errorReport.map((e: any) => e.field);
      expect(fields).toEqual(expect.arrayContaining(['orgUnitCode', 'birthDate']));
      const status = await hr.get(`/api/employees/import/${res.body.id}`).expect(200);
      expect(status.body.successRows).toBe(1);
    });

    it('xlsx olmayan dosya reddedilir', async () => {
      await hr.post('/api/employees/import').attach('file', Buffer.from('a,b,c'), 'x.xlsx').expect(400);
    });
  });
});
