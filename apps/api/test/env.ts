import { randomBytes } from 'crypto';

/** e2e testleri için izole veritabanı ve sabit test anahtarları. */
const base = process.env.TEST_DATABASE_ADMIN_URL ?? 'postgresql://postgres:postgres@localhost:5432/postgres';
export const TEST_DB_NAME = process.env.TEST_DATABASE_NAME ?? 'iks_e2e';
export const TEST_DATABASE_URL = base.replace(/\/[^/]*$/, `/${TEST_DB_NAME}`);
export const TEST_ADMIN_URL = base;

const key = (seed: string) => Buffer.from(seed.padEnd(32, '0').slice(0, 32)).toString('base64');

export function applyTestEnv() {
  Object.assign(process.env, {
    NODE_ENV: 'test',
    DATABASE_URL: TEST_DATABASE_URL,
    JWT_ACCESS_SECRET: 'e2e-test-secret-e2e-test-secret-e2e-test',
    FIELD_ENCRYPTION_KEYS: `1:${key('e2e-field-key')}`,
    BLIND_INDEX_KEY: key('e2e-blind-index'),
    TWO_FACTOR_ENFORCED: 'false',
    QUEUE_ENABLED: 'false',
    LOGIN_MAX_ATTEMPTS: '5',
    SEED_DEMO_PASSWORD: 'Demo12345!',
    RATE_LIMIT_ENABLED: 'false',
  });
  void randomBytes;
}
