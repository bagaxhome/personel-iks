import { randomBytes } from 'crypto';
import { FieldCrypto } from './crypto';

const k1 = randomBytes(32).toString('base64');
const k2 = randomBytes(32).toString('base64');
const hk = randomBytes(32).toString('base64');

describe('FieldCrypto', () => {
  const c = new FieldCrypto(`1:${k1}`, hk);

  it('şifreler ve çözer', () => {
    const enc = c.encrypt('10000000146');
    expect(enc.toString('utf8')).not.toContain('10000000146');
    expect(c.decrypt(enc)).toBe('10000000146');
  });

  it('her şifreleme farklı çıktı üretir (rastgele IV)', () => {
    expect(c.encrypt('x').equals(c.encrypt('x'))).toBe(false);
  });

  it('kurcalanmış veriyi reddeder', () => {
    const enc = c.encrypt('gizli');
    enc[enc.length - 1] ^= 1;
    expect(() => c.decrypt(enc)).toThrow();
  });

  it('blind index deterministik ve büyük/küçük harf bağımsız', () => {
    expect(c.blindIndex('tr33 ')).toBe(c.blindIndex('TR33'));
    expect(c.blindIndex('a')).not.toBe(c.blindIndex('b'));
  });

  it('anahtar rotasyonu: eski sürümle şifrelenmiş veri yeni anahtar setiyle çözülür', () => {
    const old = c.encrypt('eski');
    const rotated = new FieldCrypto(`1:${k1},2:${k2}`, hk);
    expect(rotated.decrypt(old)).toBe('eski');
    expect(rotated.encrypt('yeni')[0]).toBe(2);
  });

  it('hatalı anahtar uzunluğunu reddeder', () => {
    expect(() => new FieldCrypto('1:abcd', hk)).toThrow();
  });
});
