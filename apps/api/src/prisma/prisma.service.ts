import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@iks/db';
import { currentContext } from '../common/context/request-context';
import { extendClient, ExtendedPrismaClient } from './prisma-extensions';

/**
 * `prisma.db` soft delete + audit uygulanmış istemcidir; uygulama kodu bunu kullanır.
 * `prisma.raw` ham istemcidir (audit yazımı, silinmiş kayıtlara bilinçli erişim, raw SQL).
 */
@Injectable()
export class PrismaService implements OnModuleInit, OnModuleDestroy {
  readonly raw = new PrismaClient();
  readonly db: ExtendedPrismaClient = extendClient(this.raw);

  async onModuleInit() {
    await this.raw.$connect();
  }

  async onModuleDestroy() {
    await this.raw.$disconnect();
  }

  /** Audit kaydı yazar (iş kaydı değişikliği dışındaki olaylar için: LOGIN, EXPORT, VIEW_SENSITIVE...). */
  audit(action: string, entity: string, entityId?: string | null, extra?: { before?: unknown; after?: unknown; userId?: string }) {
    const ctx = currentContext();
    return this.raw.auditLog.create({
      data: {
        action,
        entity,
        entityId: entityId ?? null,
        before: (extra?.before as any) ?? undefined,
        after: (extra?.after as any) ?? undefined,
        userId: extra?.userId ?? ctx.userId,
        ip: ctx.ip,
        userAgent: ctx.userAgent,
        requestId: ctx.requestId,
      },
    });
  }
}
