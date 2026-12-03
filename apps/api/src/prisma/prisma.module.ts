import { Global, Module } from '@nestjs/common';
import { CryptoService } from '../common/crypto/crypto.service';
import { PrismaService } from './prisma.service';

@Global()
@Module({ providers: [PrismaService, CryptoService], exports: [PrismaService, CryptoService] })
export class PrismaModule {}
