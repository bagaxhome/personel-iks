/**
 * T.C. Kimlik Numarası doğrulaması.
 * Kurallar: 11 hane, ilk hane 0 olamaz,
 * 10. hane = ((1+3+5+7+9. haneler toplamı) * 7 - (2+4+6+8. haneler toplamı)) mod 10,
 * 11. hane = (ilk 10 hanenin toplamı) mod 10.
 */
export function isValidTckn(value: string | null | undefined): boolean {
  if (!value || !/^[1-9][0-9]{10}$/.test(value)) return false;
  const d = value.split('').map(Number);
  const odd = d[0] + d[2] + d[4] + d[6] + d[8];
  const even = d[1] + d[3] + d[5] + d[7];
  const d10 = (((odd * 7 - even) % 10) + 10) % 10;
  if (d10 !== d[9]) return false;
  const d11 = d.slice(0, 10).reduce((a, b) => a + b, 0) % 10;
  return d11 === d[10];
}

/** Yabancı Kimlik Numarası (99 ile başlar, TCKN ile aynı algoritma). */
export function isValidForeignId(value: string | null | undefined): boolean {
  return !!value && value.startsWith('99') && isValidTckn(value);
}

/** Boşlukları kaldırıp büyük harfe çevirir. */
export function normalizeIban(value: string): string {
  return value.replace(/\s+/g, '').toUpperCase();
}

/**
 * IBAN doğrulaması (ISO 13616, mod 97). Türkiye IBAN'ı için uzunluk 26 ve
 * TR + 2 kontrol hanesi + 5 hane banka kodu + 1 rezerv hane (0) + 16 hane hesap no.
 */
export function isValidIban(value: string | null | undefined): boolean {
  if (!value) return false;
  const iban = normalizeIban(value);
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{10,30}$/.test(iban)) return false;
  if (iban.startsWith('TR') && !/^TR[0-9]{2}[0-9]{5}0[A-Z0-9]{16}$/.test(iban)) return false;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let remainder = 0;
  for (const ch of rearranged) {
    const code = ch.charCodeAt(0);
    const chunk = code >= 65 ? String(code - 55) : ch;
    for (const digit of chunk) {
      remainder = (remainder * 10 + Number(digit)) % 97;
    }
  }
  return remainder === 1;
}

/** Türkiye cep/sabit telefon: +90 veya 0 ile başlayan 10 haneli numara. */
export function isValidTrPhone(value: string | null | undefined): boolean {
  if (!value) return false;
  const digits = value.replace(/[\s()-]/g, '');
  return /^(\+90|0)?[2-5][0-9]{9}$/.test(digits);
}

/** Bir TCKN'nin son 4 hanesi hariç maskelenmiş hali. */
export function maskTckn(value: string): string {
  return value.length === 11 ? `*******${value.slice(7)}` : '***';
}

export function maskIban(value: string): string {
  const iban = normalizeIban(value);
  return iban.length > 8 ? `${iban.slice(0, 4)} **** **** ${iban.slice(-4)}` : '****';
}
