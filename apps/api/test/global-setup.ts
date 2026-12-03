import { execSync } from 'child_process';
import { Client } from 'pg';
import * as path from 'path';
import { applyTestEnv, TEST_ADMIN_URL, TEST_DB_NAME, TEST_DATABASE_URL } from './env';

/** Test veritabanını sıfırdan (Türkçe ICU collation ile) oluşturur, migration ve seed uygular. */
export default async function globalSetup() {
  applyTestEnv();
  const admin = new Client({ connectionString: TEST_ADMIN_URL });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${TEST_DB_NAME} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${TEST_DB_NAME} LOCALE_PROVIDER icu ICU_LOCALE 'tr-TR' LOCALE 'C.UTF-8' TEMPLATE template0`);
  await admin.end();
  const dbDir = path.resolve(__dirname, '../../../packages/db');
  const env = { ...process.env, DATABASE_URL: TEST_DATABASE_URL };
  execSync('npx prisma migrate deploy', { cwd: dbDir, env, stdio: 'ignore' });
  execSync('npx ts-node --transpile-only seed/seed.ts', { cwd: dbDir, env, stdio: 'ignore' });
}
