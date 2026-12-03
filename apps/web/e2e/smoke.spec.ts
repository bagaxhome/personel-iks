import { expect, test, type Page } from '@playwright/test';

const PASSWORD = process.env.SEED_DEMO_PASSWORD ?? 'Demo12345!';

async function login(page: Page, email: string) {
  await page.goto('/giris');
  await page.getByLabel('E-posta').fill(email);
  await page.getByLabel('Şifre').fill(PASSWORD);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).not.toHaveURL(/\/giris/);
}

test('oturumsuz kullanıcı giriş sayfasına yönlenir', async ({ page }) => {
  await page.goto('/personel');
  await expect(page).toHaveURL(/\/giris/);
});

test('hatalı şifre hata mesajı gösterir', async ({ page }) => {
  await page.goto('/giris');
  await page.getByLabel('E-posta').fill('ik.uzman@ornek.com.tr');
  await page.getByLabel('Şifre').fill('YanlisSifre123');
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
});

test('İK uzmanı personel listesini görür, arar ve detayı açar', async ({ page }) => {
  await login(page, 'ik.uzman@ornek.com.tr');
  await page.getByRole('link', { name: 'Personel' }).first().click();
  await expect(page.getByRole('table')).toBeVisible();
  const rows = page.getByRole('table').locator('tbody tr');
  await expect.poll(() => rows.count()).toBeGreaterThan(5);

  await page.getByLabel('Ara').fill('000001');
  await expect(rows).toHaveCount(1);
  await rows.first().getByRole('link').first().click();
  await expect(page).toHaveURL(/\/personel\/[0-9a-f-]+/);
});

test('çalışan yalnızca kendi profiline erişir', async ({ page }) => {
  await login(page, 'calisan@ornek.com.tr');
  await page.goto('/profilim');
  await expect(page.getByRole('heading').first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Kullanıcılar' })).toHaveCount(0);
});
