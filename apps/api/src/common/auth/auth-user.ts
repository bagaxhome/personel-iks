import { SCOPE_RANK, type PermissionCode, type PermissionScope } from '@iks/shared';

export interface JwtPayload {
  sub: string;
  sid: string; // refresh token ailesi (oturum)
  tfaPending?: boolean;
}

export class AuthUser {
  constructor(
    readonly id: string,
    readonly email: string,
    readonly employeeId: string | null,
    readonly roles: string[],
    /** yetki kodu → en geniş kapsam */
    readonly grants: Map<string, PermissionScope>,
    readonly sessionId: string,
    readonly roleBranchIds: string[] = [],
  ) {}

  scopeOf(code: PermissionCode): PermissionScope | null {
    return this.grants.get(code) ?? null;
  }

  can(code: PermissionCode, minScope: PermissionScope = 'own'): boolean {
    const s = this.grants.get(code);
    return !!s && SCOPE_RANK[s] >= SCOPE_RANK[minScope];
  }

  toJSON() {
    return {
      id: this.id,
      email: this.email,
      employeeId: this.employeeId,
      roles: this.roles,
      permissions: Object.fromEntries(this.grants),
    };
  }
}

/** Rol yetkilerini birleştirir: aynı yetki birden fazla rolde varsa en geniş kapsam kazanır. */
export function mergeGrants(rows: { code: string; scope: PermissionScope }[]): Map<string, PermissionScope> {
  const map = new Map<string, PermissionScope>();
  for (const r of rows) {
    const cur = map.get(r.code);
    if (!cur || SCOPE_RANK[r.scope] > SCOPE_RANK[cur]) map.set(r.code, r.scope);
  }
  return map;
}
