import type { NestExpressApplication } from '@nestjs/platform-express';
import { api, createApp, login, USERS } from './helpers';

describe('Rol ve kullanıcı yönetimi (e2e)', () => {
  let app: NestExpressApplication;
  let admin: ReturnType<typeof api>;

  beforeAll(async () => {
    app = await createApp();
    admin = api(app, (await login(app, USERS.admin)).token);
  });
  afterAll(async () => app.close());

  it('sistem rolleri silinemez', async () => {
    const roles = (await admin.get('/api/roles')).body;
    expect(roles).toHaveLength(5);
    await admin.delete(`/api/roles/${roles.find((r: any) => r.code === 'EMPLOYEE').id}`).expect(403);
  });

  it('özel rol: modül + işlem + kapsam bazlı yetki tanımlanır ve kullanıcıya uygulanır', async () => {
    const role = (
      await admin
        .post('/api/roles', { name: 'Organizasyon Okuyucu', code: 'ORG_READER', grants: [{ permission: 'organization:view', scope: 'company' }] })
        .expect(201)
    ).body;
    await admin.post('/api/roles', { name: 'Hatalı', code: 'BAD_ROLE', grants: [{ permission: 'yok:var', scope: 'all' }] }).expect(400);
    const created = (await admin.post('/api/users', { email: 'okuyucu@ornek.com.tr', password: 'GucluSifre123', roleIds: [role.id] }).expect(201)).body;
    const reader = api(app, (await login(app, 'okuyucu@ornek.com.tr', 'GucluSifre123')).token);
    await reader.get('/api/org-units/tree').expect(200);
    await reader.get('/api/employees').expect(403);

    // yetki eklenince erişim açılır (önbellek süresi sonrasında)
    await admin.put(`/api/roles/${role.id}`, {
      name: 'Organizasyon Okuyucu', code: 'ORG_READER',
      grants: [{ permission: 'organization:view', scope: 'company' }, { permission: 'employee:view', scope: 'company' }],
    }).expect(200);
    await reader.get('/api/employees').expect(200);

    // pasifleştirilen kullanıcının oturumu düşer
    await admin.patch(`/api/users/${created.id}`, { isActive: false }).expect(200);
    await reader.get('/api/employees').expect(401);
  });

  it('şifre sıfırlama geçici şifre üretir', async () => {
    const roles = (await admin.get('/api/roles')).body;
    const u = (await admin.post('/api/users', { email: 'sifirla@ornek.com.tr', password: 'IlkSifre12345', roleIds: [roles[0].id] }).expect(201)).body;
    const r = await admin.post(`/api/users/${u.id}/reset-password`).expect(201);
    expect(r.body.temporaryPassword.length).toBeGreaterThanOrEqual(10);
    expect((await login(app, 'sifirla@ornek.com.tr', 'IlkSifre12345')).res.status).toBe(401);
    expect((await login(app, 'sifirla@ornek.com.tr', r.body.temporaryPassword)).res.status).toBe(200);
  });

  it('zayıf şifre reddedilir', async () => {
    const roles = (await admin.get('/api/roles')).body;
    await admin.post('/api/users', { email: 'zayif@ornek.com.tr', password: '123456', roleIds: [roles[0].id] }).expect(400);
  });
});
