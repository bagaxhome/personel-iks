import type { PaginationInput } from '@iks/shared';

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export const pageArgs = (p: Pick<PaginationInput, 'page' | 'pageSize'>) => ({ skip: (p.page - 1) * p.pageSize, take: p.pageSize });

export const paged = <T>(items: T[], total: number, p: Pick<PaginationInput, 'page' | 'pageSize'>): Paged<T> => ({
  items,
  total,
  page: p.page,
  pageSize: p.pageSize,
  totalPages: Math.max(1, Math.ceil(total / p.pageSize)),
});

/** İzin verilen alanlar dışında sıralamaya izin vermez (SQL/ORM enjeksiyonuna karşı). */
export function orderBy(sort: string | undefined, order: 'asc' | 'desc', allowed: string[], fallback: string) {
  const field = sort && allowed.includes(sort) ? sort : fallback;
  return { [field]: order };
}
