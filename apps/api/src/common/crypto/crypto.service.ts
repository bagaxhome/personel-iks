import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FieldCrypto } from '@iks/db';
import type { Env } from '../../config/env';

@Injectable()
export class CryptoService extends FieldCrypto {
  constructor(config: ConfigService<Env, true>) {
    super(config.get('FIELD_ENCRYPTION_KEYS', { infer: true }), config.get('BLIND_INDEX_KEY', { infer: true }));
  }
}
