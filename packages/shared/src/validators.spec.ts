import { isValidIban, isValidTckn, isValidForeignId, isValidTrPhone, maskTckn, maskIban, normalizeIban } from './validators';

describe('TCKN doğrulama', () => {
  it.each(['10000000146', '11111111110', '12345678950'])('%s geçerli', (v) => expect(isValidTckn(v)).toBe(true));
  it.each([
    ['01234567890', 'sıfırla başlıyor'],
    ['1234567895', '10 hane'],
    ['12345678951', '11. hane hatalı'],
    ['12345678940', '10. hane hatalı'],
    ['1234567895a', 'harf içeriyor'],
    ['', 'boş'],
  ])('%s geçersiz (%s)', (v) => expect(isValidTckn(v)).toBe(false));
  it('yabancı kimlik no 99 ile başlamalı', () => {
    expect(isValidForeignId('10000000146')).toBe(false);
    expect(isValidForeignId('99999999990')).toBe(isValidTckn('99999999990'));
  });
  it('maskeler', () => expect(maskTckn('10000000146')).toBe('*******0146'));
});

describe('IBAN doğrulama', () => {
  it('geçerli TR IBAN', () => {
    expect(isValidIban('TR330006100519786457841326')).toBe(true);
    expect(isValidIban('TR33 0006 1005 1978 6457 8413 26')).toBe(true);
  });
  it('geçerli yabancı IBAN', () => expect(isValidIban('DE89370400440532013000')).toBe(true));
  it('kontrol hanesi hatalı', () => expect(isValidIban('TR340006100519786457841326')).toBe(false));
  it('TR uzunluğu hatalı', () => expect(isValidIban('TR33000610051978645784132')).toBe(false));
  it('rezerv hane 0 olmalı', () => expect(isValidIban('TR330006110519786457841326')).toBe(false));
  it('normalize eder', () => expect(normalizeIban('tr33 0006')).toBe('TR330006'));
  it('maskeler', () => expect(maskIban('TR330006100519786457841326')).toBe('TR33 **** **** 1326'));
});

describe('Telefon doğrulama', () => {
  it.each(['05321234567', '+905321234567', '0 (532) 123 45 67', '02121234567'])('%s geçerli', (v) =>
    expect(isValidTrPhone(v)).toBe(true),
  );
  it.each(['12345', '0632123456', '+1 555 123 4567'])('%s geçersiz', (v) => expect(isValidTrPhone(v)).toBe(false));
});
