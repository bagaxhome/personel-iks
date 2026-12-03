import { authenticator } from 'otplib';
import { api, createApp, login, USERS } from './helpers';

describe('2FA zorunluluğu (e2e)', () => {
  it('İK Yöneticisi 2FA kurmadan yalnızca kurulum uç noktalarına erişebilir', async () => {
    process.env.TWO_FACTOR_ENFORCED = 'true';
    const app = await createApp();
    try {
      const { res, token } = await login(app, USERS.hr);
      expect(res.body.twoFactorSetupRequired).toBe(true);
      const blocked = await api(app, token).get('/api/employees');
      expect(blocked.status).toBe(403);
      expect(blocked.body.code).toBe('TFA_SETUP_REQUIRED');
      await api(app, token).get('/api/auth/me').expect(200);

      const setup = await api(app, token).post('/api/auth/2fa/setup').expect(201);
      const enabled = await api(app, token).post('/api/auth/2fa/enable', { code: authenticator.generate(setup.body.secret) }).expect(200);
      expect(enabled.body.twoFactorSetupRequired).toBe(false);
      await api(app, enabled.body.accessToken).get('/api/employees').expect(200);

      // Çalışan rolü için zorunlu değil
      const emp = await login(app, USERS.employee);
      expect(emp.res.body.twoFactorSetupRequired).toBe(false);

      await api(app, enabled.body.accessToken)
        .post('/api/auth/2fa/disable', { password: 'Demo12345!', code: authenticator.generate(setup.body.secret) })
        .expect(204);
    } finally {
      process.env.TWO_FACTOR_ENFORCED = 'false';
      await app.close();
    }
  });
});
