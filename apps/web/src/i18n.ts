import { getRequestConfig } from 'next-intl/server';

/** Şimdilik tek dil (tr). İngilizce için messages/en.json eklenip locale seçimi açılabilir. */
export const locales = ['tr', 'en'] as const;
export const defaultLocale = 'tr';

export default getRequestConfig(async () => {
  const locale = defaultLocale;
  return { locale, messages: (await import(`../messages/${locale}.json`)).default, timeZone: 'Europe/Istanbul' };
});
