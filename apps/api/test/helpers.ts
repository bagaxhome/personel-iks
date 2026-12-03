import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { applyTestEnv } from './env';

applyTestEnv();

export const PASSWORD = 'Demo12345!';
export const USERS = {
  admin: 'admin@ornek.com.tr',
  hr: 'ik.yonetici@ornek.com.tr',
  specialist: 'ik.uzman@ornek.com.tr',
  manager: 'bt.yonetici@ornek.com.tr',
  employee: 'calisan@ornek.com.tr',
};

export async function createApp(): Promise<NestExpressApplication> {
  const { AppModule } = await import('../src/app.module');
  const { configureApp } = await import('../src/main');
  const moduleRef = await Test.createTestingModule({ imports: [AppModule.register()] }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  await configureApp(app);
  await app.init();
  return app;
}

export async function login(app: NestExpressApplication, email: string, password = PASSWORD, totpCode?: string) {
  const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password, totpCode });
  return { res, token: res.body.accessToken as string, cookie: res.headers['set-cookie'] as unknown as string[] };
}

export function api(app: NestExpressApplication, token: string) {
  const server = app.getHttpServer();
  const auth = (r: request.Test) => r.set('authorization', `Bearer ${token}`);
  return {
    get: (url: string) => auth(request(server).get(url)),
    post: (url: string, body?: object) => auth(request(server).post(url)).send(body),
    patch: (url: string, body?: object) => auth(request(server).patch(url)).send(body),
    put: (url: string, body?: object) => auth(request(server).put(url)).send(body),
    delete: (url: string) => auth(request(server).delete(url)),
  };
}
