import type { NestExpressApplication } from '@nestjs/platform-express';
import { api, createApp, login, USERS } from './helpers';

describe('Organizasyon (e2e)', () => {
  let app: NestExpressApplication;
  let hr: ReturnType<typeof api>;
  let employee: ReturnType<typeof api>;
  let companyId: string;

  beforeAll(async () => {
    app = await createApp();
    hr = api(app, (await login(app, USERS.hr)).token);
    employee = api(app, (await login(app, USERS.employee)).token);
    companyId = (await hr.get('/api/companies')).body[0].id;
  });
  afterAll(async () => app.close());

  it('ağaç: 5 departman, alt birimler ve çalışan sayıları', async () => {
    const tree = (await hr.get('/api/org-units/tree')).body;
    expect(tree.map((n: any) => n.code)).toEqual(['IK', 'BT', 'FIN', 'SAT', 'OPS']);
    const bt = tree.find((n: any) => n.code === 'BT');
    expect(bt.children.map((c: any) => c.code)).toEqual(['BT-YZL', 'BT-SYS']);
    expect(bt.manager).not.toBeNull();
  });

  it('çalışan organizasyonu görebilir ama değiştiremez', async () => {
    await employee.get('/api/org-units/tree').expect(200);
    await employee.post('/api/org-units', { companyId, type: 'UNIT', name: 'X', code: 'X' }).expect(403);
  });

  it('birim oluşturur, sürükle-bırak ile taşır, döngüyü engeller', async () => {
    const tree = (await hr.get('/api/org-units/tree')).body;
    const ik = tree.find((n: any) => n.code === 'IK');
    const fin = tree.find((n: any) => n.code === 'FIN');
    const unit = (await hr.post('/api/org-units', { companyId, type: 'UNIT', name: 'Bordro', code: 'IK-BRD', parentId: ik.id }).expect(201)).body;
    await hr.post('/api/org-units', { companyId, type: 'UNIT', name: 'Tekrar', code: 'IK-BRD' }).expect(409);
    await hr.patch(`/api/org-units/${unit.id}/move`, { parentId: fin.id, sortOrder: 0 }).expect(200);
    const after = (await hr.get('/api/org-units/tree')).body.find((n: any) => n.code === 'FIN');
    expect(after.children[0].code).toBe('IK-BRD');
    // üst birimi kendi alt birimine taşımak
    await hr.patch(`/api/org-units/${fin.id}/move`, { parentId: unit.id }).expect(400);
    await hr.delete(`/api/org-units/${unit.id}`).expect(204);
  });

  it('çalışanı olan birim silinemez', async () => {
    const bt = (await hr.get('/api/org-units')).body.find((u: any) => u.code === 'BT-YZL');
    await hr.delete(`/api/org-units/${bt.id}`).expect(409);
  });

  it('kadro: planlanan, dolu ve boş sayıları', async () => {
    const slots = (await hr.get('/api/headcount-slots')).body;
    const dev = slots.find((s: any) => s.position.code === 'YZL-GEL');
    expect(dev.plannedCount).toBe(6);
    expect(dev.filledCount + dev.vacantCount - dev.overCount).toBe(6);
  });

  it('şube ve pozisyon listeleri sayfalı ve aranabilir', async () => {
    const b = (await hr.get('/api/branches?q=Ankara')).body;
    expect(b.total).toBe(1);
    const p = (await hr.get('/api/positions?page=1&pageSize=5&sort=title')).body;
    expect(p.items).toHaveLength(5);
    expect(p.totalPages).toBeGreaterThan(1);
  });

  it('masraf merkezi döngü kontrolü', async () => {
    const ccs = (await hr.get('/api/cost-centers')).body;
    const parent = (await hr.post('/api/cost-centers', { companyId, code: 'CC-900', name: 'Ana' })).body;
    const child = (await hr.post('/api/cost-centers', { companyId, code: 'CC-901', name: 'Alt', parentId: parent.id })).body;
    await hr.patch(`/api/cost-centers/${parent.id}`, { parentId: child.id }).expect(400);
    expect(ccs.length).toBeGreaterThanOrEqual(5);
  });
});
