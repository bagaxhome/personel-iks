import { applyDecorators } from '@nestjs/common';
import { ApiBody, ApiQuery } from '@nestjs/swagger';
import type { ZodTypeAny } from 'zod';

/** Zod şemasını Swagger'da basit bir örnek gövde olarak gösterir. */
export function ApiZodBody(schema: ZodTypeAny, example?: Record<string, unknown>) {
  const shape = (schema as any)._def?.schema?._def?.shape?.() ?? (schema as any)._def?.shape?.() ?? {};
  const properties = Object.fromEntries(Object.keys(shape).map((k) => [k, { type: 'string' }]));
  return applyDecorators(ApiBody({ schema: { type: 'object', properties, example } }));
}

export function ApiPaging() {
  return applyDecorators(
    ApiQuery({ name: 'page', required: false, type: Number }),
    ApiQuery({ name: 'pageSize', required: false, type: Number }),
    ApiQuery({ name: 'sort', required: false }),
    ApiQuery({ name: 'order', required: false, enum: ['asc', 'desc'] }),
    ApiQuery({ name: 'q', required: false, description: 'Arama' }),
  );
}
