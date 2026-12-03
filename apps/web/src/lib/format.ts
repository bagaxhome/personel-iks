export { formatDateTr, formatTry, compareTr } from '@iks/shared';

/** <input type="date"> değeri (YYYY-AA-GG) */
export const toInputDate = (v?: string | Date | null) => (v ? new Date(v).toISOString().slice(0, 10) : '');

export const formatDateTimeTr = (v?: string | Date | null) =>
  v ? new Intl.DateTimeFormat('tr-TR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Istanbul' }).format(new Date(v)) : '';
