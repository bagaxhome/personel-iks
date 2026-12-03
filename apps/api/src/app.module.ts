import { BullModule } from '@nestjs/bullmq';
import { DynamicModule, MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { validateEnv, type Env } from './config/env';
import { CommonAuthModule } from './common/auth/auth.module';
import { JwtAuthGuard } from './common/auth/jwt-auth.guard';
import { PermissionGuard } from './common/auth/permission.guard';
import { RequestContextMiddleware } from './common/context/request-context.middleware';
import { AllExceptionsFilter } from './common/http/all-exceptions.filter';
import { StorageModule } from './common/storage/storage.module';
import { PrismaModule } from './prisma/prisma.module';
import { AuditModule } from './modules/audit/audit.module';
import { AuthModule } from './modules/auth/auth.module';
import { EmployeesModule } from './modules/employees/employees.module';
import { HealthController } from './modules/health/health.controller';
import { IamModule } from './modules/iam/iam.module';
import { OrganizationModule } from './modules/organization/organization.module';

const queueEnabled = () => process.env.QUEUE_ENABLED !== 'false';

const bullRoot = () =>
  BullModule.forRootAsync({
    inject: [ConfigService],
    useFactory: (config: ConfigService<Env, true>) => ({ connection: { url: config.get('REDIS_URL', { infer: true }) } }),
  });

const base = () => [
  ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
  PrismaModule,
  StorageModule,
  CommonAuthModule,
];

@Module({})
export class AppModule implements NestModule {
  static register(): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ...base(),
        ThrottlerModule.forRoot({ throttlers: [{ ttl: 60_000, limit: 300 }], skipIf: () => process.env.RATE_LIMIT_ENABLED === 'false' }),
        ...(queueEnabled() ? [bullRoot()] : []),
        AuthModule,
        IamModule,
        OrganizationModule,
        EmployeesModule.register({ queue: queueEnabled() }),
        AuditModule,
      ],
      controllers: [HealthController],
      providers: [
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useExisting: JwtAuthGuard },
        { provide: APP_GUARD, useExisting: PermissionGuard },
        { provide: APP_FILTER, useClass: AllExceptionsFilter },
      ],
    };
  }

  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestContextMiddleware).forRoutes('*');
  }
}

/** Arka plan işleri süreci (BullMQ). API ile aynı kod tabanı, ayrı süreç/konteyner. */
@Module({})
export class WorkerModule {
  static register(): DynamicModule {
    return {
      module: WorkerModule,
      imports: [...base(), bullRoot(), EmployeesModule.register({ queue: true, worker: true })],
    };
  }
}
