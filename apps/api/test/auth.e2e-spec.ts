import type { NestExpressApplication } from '@nestjs/platform-express';
import { authenticator } from 'otplib';
import request from 'supertest';
import { api, createApp, login, USERS } from './helpers';

describe('Kimlik doğrulama (e2e)', () => {
  let app: NestExpressApplication;
  beforeAll(async () => (app = await createApp()));
  afterAll(async () => app.close());

  it('doğru bilgilerle giriş yapar, refresh token httpOnly çerezde döner', async () => {
    const { res } = await login(app, USERS.hr);
    expect(res.status).toBe(200);
    expect(res.body.accessToken).toBeDefined();
    expect(res.body.refreshToken).toBeUndefined();
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toMatch(/iks_rt=.*HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
  });

  it('hatalı şifrede aynı genel mesajı verir (kullanıcı sızdırmaz)', async () => {
    const a = await login(app, USERS.hr, 'yanlis');
    const b = await login(app, 'yok@ornek.com.tr', 'yanlis');
    expect(a.res.status).toBe(401);
    expect(b.res.status).toBe(401);
    expect(a.res.body.message).toBe(b.res.body.message);
  });

  it('token olmadan korumalı uç noktaya erişilemez', async () => {
    await request(app.getHttpServer()).get('/api/employees').expect(401);
    await request(app.getHttpServer()).get('/api/employees').set('authorization', 'Bearer bozuk').expect(401);
  });

  it('5 başarısız denemeden sonra hesabı kilitler, doğru şifre de reddedilir', async () => {
    const email = USERS.specialist;
    for (let i = 0; i < 5; i++) await login(app, email, 'yanlis-sifre');
    const locked = await login(app, email);
    expect(locked.res.status).toBe(403);
    expect(locked.res.body.code).toBe('ACCOUNT_LOCKED');
    // admin kilidi açar
    const admin = await login(app, USERS.admin);
    const users = await api(app, admin.token).get('/api/users?q=ik.uzman');
    await api(app, admin.token).post(`/api/users/${users.body.items[0].id}/unlock`).expect(204);
    expect((await login(app, email)).res.status).toBe(200);
  });

  it('refresh rotasyonu: eski token tekrar kullanılırsa tüm oturum iptal edilir', async () => {
    const { cookie, token } = await login(app, USERS.manager);
    const server = app.getHttpServer();
    const r1 = await request(server).post('/api/auth/refresh').set('Cookie', cookie).expect(200);
    const newCookie = r1.headers['set-cookie'] as unknown as string[];
    // eski token yeniden kullanılıyor → çalınma şüphesi
    await request(server).post('/api/auth/refresh').set('Cookie', cookie).expect(401);
    // yeni token da artık geçersiz (aile iptal edildi)
    await request(server).post('/api/auth/refresh').set('Cookie', newCookie).expect(401);
    // access token da oturumla birlikte geçersizleşir
    await new Promise((r) => setTimeout(r, 11_000)); // yetki önbelleği süresi
    await api(app, token).get('/api/auth/me').expect(401);
  }, 30_000);

  it('çıkış yapınca refresh çalışmaz', async () => {
    const { cookie } = await login(app, USERS.employee);
    const server = app.getHttpServer();
    await request(server).post('/api/auth/logout').set('Cookie', cookie).expect(204);
    await request(server).post('/api/auth/refresh').set('Cookie', cookie).expect(401);
  });

  it('2FA: kurulum, etkinleştirme ve kodla giriş', async () => {
    const { token } = await login(app, USERS.admin);
    const setup = await api(app, token).post('/api/auth/2fa/setup').expect(201);
    expect(setup.body.qrDataUrl).toMatch(/^data:image\/png;base64,/);
    await api(app, token).post('/api/auth/2fa/enable', { code: '000000' }).expect(401);
    await api(app, token).post('/api/auth/2fa/enable', { code: authenticator.generate(setup.body.secret) }).expect(200);

    const noCode = await login(app, USERS.admin);
    expect(noCode.res.status).toBe(401);
    expect(noCode.res.body.code).toBe('TOTP_REQUIRED');
    const withCode = await login(app, USERS.admin, undefined, authenticator.generate(setup.body.secret));
    expect(withCode.res.status).toBe(200);

    // kapat (sonraki testler etkilenmesin)
    await api(app, withCode.token)
      .post('/api/auth/2fa/disable', { password: 'Demo12345!', code: authenticator.generate(setup.body.secret) })
      .expect(204);
  });

  it('me: roller ve yetkiler döner', async () => {
    const { token } = await login(app, USERS.manager);
    const me = await api(app, token).get('/api/auth/me').expect(200);
    expect(me.body.roles).toEqual(expect.arrayContaining(['DEPARTMENT_MANAGER', 'EMPLOYEE']));
    expect(me.body.permissions['employee:view']).toBe('team');
  });

  it('giriş olayları audit log’a yazılır', async () => {
    const { token } = await login(app, USERS.hr);
    const logs = await api(app, token).get('/api/audit-logs?action=LOGIN_FAILED&pageSize=50').expect(200);
    expect(logs.body.total).toBeGreaterThan(0);
  });
});
