import { compareTr, formatDateTr, formatTry, fullYearsBetween, parseDateTr } from './format';

describe('biçimlendirme', () => {
  it('GG.AA.YYYY', () => expect(formatDateTr(new Date(Date.UTC(2026, 0, 5)))).toBe('05.01.2026'));
  it('tarih ayrıştırır', () => expect(parseDateTr('29.02.2024')?.toISOString()).toBe('2024-02-29T00:00:00.000Z'));
  it('geçersiz tarihi reddeder', () => expect(parseDateTr('29.02.2025')).toBeNull());
  it('TL biçimi', () => expect(formatTry(1234.5).replace(/\s/g, ' ')).toMatch(/1\.234,50/));
  it('Türkçe sıralama', () => {
    expect(['Şahin', 'Çelik', 'Ziya', 'Can', 'Ömer', 'Özlem', 'İsmail', 'Ilgaz'].sort(compareTr)).toEqual([
      'Can', 'Çelik', 'Ilgaz', 'İsmail', 'Ömer', 'Özlem', 'Şahin', 'Ziya',
    ]);
  });
  it('tam yıl', () => {
    expect(fullYearsBetween(new Date('2020-03-10'), new Date('2025-03-09'))).toBe(4);
    expect(fullYearsBetween(new Date('2020-03-10'), new Date('2025-03-10'))).toBe(5);
  });
});
