import { defineConfig } from '@playwright/test';

/**
 * Uçtan uca arayüz testleri. API (4000) ve web (3000) çalışır durumda olmalı:
 *   docker compose up  veya  pnpm dev
 * WEB_URL ile farklı adres verilebilir.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: process.env.WEB_URL ?? 'http://localhost:3000',
    locale: 'tr-TR',
    trace: 'off',
  },
});
