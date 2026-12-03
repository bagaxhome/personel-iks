/** GG.AA.YYYY biçiminde tarih. */
export function formatDateTr(value: Date | string | null | undefined): string {
  if (!value) return '';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '';
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${dd}.${mm}.${d.getUTCFullYear()}`;
}

/** "GG.AA.YYYY" → Date (UTC gece yarısı). Geçersizse null. */
export function parseDateTr(value: string): Date | null {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value.trim());
  if (!m) return null;
  const [, dd, mm, yyyy] = m;
  const d = new Date(Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd)));
  return d.getUTCDate() === Number(dd) && d.getUTCMonth() === Number(mm) - 1 ? d : null;
}

const tl = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' });
export function formatTry(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '';
  return tl.format(Number(value));
}

const collator = new Intl.Collator('tr', { sensitivity: 'base' });
/** Türkçe karakterlere duyarlı sıralama karşılaştırıcısı. */
export const compareTr = (a: string, b: string) => collator.compare(a, b);

/** Tam yıl farkı (kıdem/yaş). */
export function fullYearsBetween(from: Date, to: Date): number {
  let years = to.getUTCFullYear() - from.getUTCFullYear();
  const m = to.getUTCMonth() - from.getUTCMonth();
  if (m < 0 || (m === 0 && to.getUTCDate() < from.getUTCDate())) years--;
  return years;
}
