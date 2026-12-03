import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Prisma } from '@iks/db';
import { auditQuerySchema } from '@iks/shared';
import { z } from 'zod';
import { RequirePermission } from '../../common/auth/decorators';
import { pageArgs, paged } from '../../common/http/pagination';
import { ApiPaging } from '../../common/http/swagger';
import { ZodPipe } from '../../common/http/zod.pipe';
import { PrismaService } from '../../prisma/prisma.service';

@ApiTags('Denetim kaydı')
@ApiBearerAuth()
@Controller('audit-logs')
export class AuditController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiPaging()
  @RequirePermission('audit:view')
  @ApiOperation({ summary: 'Denetim kayıtları: kim, ne zaman, hangi kayıt, eski/yeni değer' })
  async list(@Query(new ZodPipe(auditQuerySchema)) q: z.infer<typeof auditQuerySchema>) {
    const where: Prisma.AuditLogWhereInput = {
      ...(q.entity ? { entity: q.entity } : {}),
      ...(q.entityId ? { entityId: q.entityId } : {}),
      ...(q.userId ? { userId: q.userId } : {}),
      ...(q.action ? { action: q.action } : {}),
      ...(q.from || q.to ? { createdAt: { gte: q.from, lte: q.to } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.raw.auditLog.findMany({ where, ...pageArgs(q), orderBy: { id: q.order } }),
      this.prisma.raw.auditLog.count({ where }),
    ]);
    const userIds = [...new Set(rows.map((r) => r.userId).filter((x): x is string => !!x))];
    const users = await this.prisma.raw.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, email: true, employee: { select: { firstName: true, lastName: true } } },
    });
    const byId = new Map(users.map((u) => [u.id, u]));
    return paged(
      rows.map((r) => {
        const u = r.userId ? byId.get(r.userId) : undefined;
        return {
          ...r,
          id: r.id.toString(),
          user: u ? { id: u.id, email: u.email, name: u.employee ? `${u.employee.firstName} ${u.employee.lastName}` : u.email } : null,
        };
      }),
      total,
      q,
    );
  }
}
