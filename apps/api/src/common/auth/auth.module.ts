import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import type { Env } from '../../config/env';
import { AccessService } from './access.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { PermissionGuard } from './permission.guard';
import { UserAccessLoader } from './user-access.loader';

@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        secret: config.get('JWT_ACCESS_SECRET', { infer: true }),
        signOptions: { expiresIn: config.get('JWT_ACCESS_TTL', { infer: true }), issuer: 'iks' },
        verifyOptions: { issuer: 'iks' },
      }),
    }),
  ],
  providers: [UserAccessLoader, AccessService, JwtAuthGuard, PermissionGuard],
  exports: [UserAccessLoader, AccessService, JwtAuthGuard, PermissionGuard],
})
export class CommonAuthModule {}
