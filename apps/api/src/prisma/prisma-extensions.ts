import { AUDIT_EXCLUDED_MODELS, AUDIT_MASKED_FIELDS, Prisma, PrismaClient, SOFT_DELETE_MODELS } from '@iks/db';
import { currentContext } from '../common/context/request-context';

const READ_OPS = new Set(['findMany', 'findFirst', 'findFirstOrThrow', 'findUnique', 'findUniqueOrThrow', 'count', 'aggregate', 'groupBy']);

/** Prisma model adı → delegate adı (camelCase). */
const delegateName = (model: string) => model.charAt(0).toLowerCase() + model.slice(1);

/** Audit için değeri güvenli hale getirir: şifreli alanlar ve gizli alanlar maskelenir. */
export function sanitizeForAudit(record: unknown): Record<string, unknown> | null {
  if (!record || typeof record !== 'object') return null;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(record as Record<string, unknown>)) {
    if (AUDIT_MASKED_FIELDS.has(k) || k.endsWith('Hash')) continue;
    if (k.endsWith('Enc')) {
      out[k] = v ? '[şifreli]' : null;
      continue;
    }
    if (v instanceof Date) out[k] = v.toISOString();
    else if (typeof v === 'bigint') out[k] = v.toString();
    else if (v instanceof Uint8Array) out[k] = '[ikili]';
    else if (v && typeof v === 'object' && !Array.isArray(v) && 'toFixed' in (v as object)) out[k] = String(v);
    else if (v === null || ['string', 'number', 'boolean'].includes(typeof v) || Array.isArray(v)) out[k] = v;
  }
  return out;
}

/** Yalnızca değişen alanları tutar (UPDATE kayıtlarını okunur kılar). Şifreli alanlar için değişti/değişmedi bilgisi. */
export function diffForAudit(before: Record<string, unknown> | null, after: Record<string, unknown> | null, rawBefore?: any, rawAfter?: any) {
  if (!before || !after) return { before, after };
  const b: Record<string, unknown> = {};
  const a: Record<string, unknown> = {};
  for (const key of Object.keys(after)) {
    if (key === 'updatedAt' || key === 'updatedById') continue;
    if (key.endsWith('Enc')) {
      const x = rawBefore?.[key];
      const y = rawAfter?.[key];
      const changed = x && y ? !Buffer.from(x).equals(Buffer.from(y)) : x !== y;
      if (changed) {
        b[key] = before[key];
        a[key] = '[şifreli — değişti]';
      }
      continue;
    }
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
      b[key] = before[key];
      a[key] = after[key];
    }
  }
  return { before: b, after: a };
}

/**
 * Prisma istemcisine soft delete, kullanıcı damgası (createdById/updatedById) ve audit log ekler.
 * - Okumalar: deletedAt kolonu olan modellerde varsayılan olarak silinmişler gizlenir
 *   (where içinde deletedAt açıkça verilirse dokunulmaz).
 * - delete/deleteMany: fiziksel silme yerine deletedAt doldurulur.
 * - create/update/delete: audit_logs'a eski/yeni değerlerle yazılır.
 */
export function extendClient(base: PrismaClient) {
  const writeAudit = (data: Prisma.AuditLogUncheckedCreateInput) => {
    const ctx = currentContext();
    return base.auditLog.create({
      data: { ...data, userId: data.userId ?? ctx.userId, ip: ctx.ip, userAgent: ctx.userAgent, requestId: ctx.requestId },
    });
  };

  return base.$extends({
    name: 'iks-soft-delete-audit',
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          const soft = SOFT_DELETE_MODELS.has(model);
          const audited = !AUDIT_EXCLUDED_MODELS.has(model);
          const userId = currentContext().userId;
          const delegate = (base as any)[delegateName(model)];
          const a: any = args ?? {};

          if (soft && READ_OPS.has(operation)) {
            a.where = a.where ?? {};
            if (a.where.deletedAt === undefined) a.where.deletedAt = null;
            return query(a);
          }

          if (operation === 'create') {
            if (soft && userId) a.data = { createdById: userId, ...a.data };
            const result: any = await query(a);
            if (audited) await writeAudit({ action: 'CREATE', entity: model, entityId: String(result?.id ?? ''), after: sanitizeForAudit(result) as any });
            return result;
          }

          if (operation === 'createMany' || operation === 'createManyAndReturn') {
            if (soft && userId) {
              const rows = Array.isArray(a.data) ? a.data : [a.data];
              a.data = rows.map((r: any) => ({ createdById: userId, ...r }));
            }
            const result: any = await query(a);
            if (audited) await writeAudit({ action: 'CREATE', entity: model, after: { count: Array.isArray(result) ? result.length : result?.count } as any });
            return result;
          }

          if (operation === 'update' || operation === 'upsert') {
            if (soft && userId) {
              if (operation === 'update') a.data = { updatedById: userId, ...a.data };
              else {
                a.update = { updatedById: userId, ...a.update };
                a.create = { createdById: userId, ...a.create };
              }
            }
            const before = audited ? await delegate.findUnique({ where: a.where }) : null;
            const result: any = await query(a);
            if (audited) {
              const diff = diffForAudit(sanitizeForAudit(before), sanitizeForAudit(result), before, result);
              if (!before || Object.keys(diff.after ?? {}).length > 0) {
                await writeAudit({
                  action: before ? (a.data?.deletedAt ? 'DELETE' : 'UPDATE') : 'CREATE',
                  entity: model,
                  entityId: String(result?.id ?? ''),
                  before: diff.before as any,
                  after: diff.after as any,
                });
              }
            }
            return result;
          }

          if (operation === 'updateMany' || operation === 'updateManyAndReturn') {
            if (soft && userId) a.data = { updatedById: userId, ...a.data };
            if (soft) {
              a.where = a.where ?? {};
              if (a.where.deletedAt === undefined) a.where.deletedAt = null;
            }
            const result: any = await query(a);
            if (audited) await writeAudit({ action: 'UPDATE', entity: model, before: { where: JSON.parse(JSON.stringify(a.where ?? {})) } as any, after: sanitizeForAudit(a.data) as any });
            return result;
          }

          if (operation === 'delete') {
            if (!soft) {
              const result: any = await query(a);
              if (audited) await writeAudit({ action: 'DELETE', entity: model, entityId: String(result?.id ?? ''), before: sanitizeForAudit(result) as any });
              return result;
            }
            const result = await delegate.update({ where: a.where, data: { deletedAt: new Date(), deletedById: userId ?? null } });
            if (audited) await writeAudit({ action: 'DELETE', entity: model, entityId: String(result?.id ?? ''), before: sanitizeForAudit(result) as any });
            return result;
          }

          if (operation === 'deleteMany') {
            if (!soft) return query(a);
            const where = { ...(a.where ?? {}), deletedAt: null };
            const result = await delegate.updateMany({ where, data: { deletedAt: new Date(), deletedById: userId ?? null } });
            if (audited) await writeAudit({ action: 'DELETE', entity: model, before: { where: JSON.parse(JSON.stringify(a.where ?? {})) } as any, after: { count: result.count } as any });
            return result;
          }

          return query(a);
        },
      },
    },
  });
}

export type ExtendedPrismaClient = ReturnType<typeof extendClient>;
