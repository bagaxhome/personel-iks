import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'crypto';

/**
 * Alan bazlı şifreleme (AES-256-GCM) ve arama için blind index (HMAC-SHA256).
 * Şifreli değer biçimi: [1 bayt sürüm][12 bayt IV][16 bayt auth tag][şifreli veri]
 * Sürüm baytı anahtar rotasyonuna izin verir (FIELD_ENCRYPTION_KEYS="1:base64,2:base64").
 */
export class FieldCrypto {
  private readonly keys = new Map<number, Buffer>();
  private readonly currentVersion: number;
  private readonly hmacKey: Buffer;

  constructor(keySpec: string, hmacKeyB64: string) {
    if (!keySpec) throw new Error('FIELD_ENCRYPTION_KEYS tanımlı değil');
    if (!hmacKeyB64) throw new Error('BLIND_INDEX_KEY tanımlı değil');
    for (const part of keySpec.split(',')) {
      const [v, k] = part.includes(':') ? part.split(':') : ['1', part];
      const key = Buffer.from(k.trim(), 'base64');
      if (key.length !== 32) throw new Error(`Şifreleme anahtarı ${v} 32 bayt (base64) olmalı`);
      this.keys.set(Number(v), key);
    }
    this.currentVersion = Math.max(...this.keys.keys());
    this.hmacKey = Buffer.from(hmacKeyB64, 'base64');
    if (this.hmacKey.length < 32) throw new Error('BLIND_INDEX_KEY en az 32 bayt olmalı');
  }

  static fromEnv(env: NodeJS.ProcessEnv = process.env): FieldCrypto {
    return new FieldCrypto(env.FIELD_ENCRYPTION_KEYS ?? '', env.BLIND_INDEX_KEY ?? '');
  }

  encrypt(plain: string): Buffer {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.keys.get(this.currentVersion)!, iv);
    const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return Buffer.concat([Buffer.from([this.currentVersion]), iv, cipher.getAuthTag(), enc]);
  }

  decrypt(payload: Buffer | Uint8Array): string {
    const buf = Buffer.from(payload);
    const key = this.keys.get(buf[0]);
    if (!key) throw new Error(`Bilinmeyen anahtar sürümü: ${buf[0]}`);
    const decipher = createDecipheriv('aes-256-gcm', key, buf.subarray(1, 13));
    decipher.setAuthTag(buf.subarray(13, 29));
    return Buffer.concat([decipher.update(buf.subarray(29)), decipher.final()]).toString('utf8');
  }

  encryptNullable(plain: string | number | null | undefined): Buffer | null {
    return plain === null || plain === undefined || plain === '' ? null : this.encrypt(String(plain));
  }

  decryptNullable(payload: Buffer | Uint8Array | null | undefined): string | null {
    return payload ? this.decrypt(payload) : null;
  }

  /** Eşitlik araması için deterministik özet. Değer normalize edilmiş olmalı. */
  blindIndex(value: string): string {
    return createHmac('sha256', this.hmacKey).update(value.trim().toUpperCase()).digest('hex');
  }
}
