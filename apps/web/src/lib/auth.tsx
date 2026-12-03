'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { PermissionCode, PermissionScope } from '@iks/shared';
import { SCOPE_RANK } from '@iks/shared';
import { usePathname, useRouter } from 'next/navigation';
import * as React from 'react';
import { api, refreshSession, tokenStore } from './api';

export interface Me {
  id: string;
  email: string;
  employeeId: string | null;
  roles: string[];
  permissions: Record<string, PermissionScope>;
  totpEnabled: boolean;
  mustChangePassword: boolean;
  employee: { id: string; firstName: string; lastName: string; employeeNo: string } | null;
}

const Ctx = React.createContext<{ me: Me | null; can: (c: PermissionCode, min?: PermissionScope) => boolean; logout: () => Promise<void> }>({
  me: null,
  can: () => false,
  logout: async () => {},
});

export function useAuth() {
  return React.useContext(Ctx);
}

/** Korunan sayfalar: sayfa yenilendiğinde refresh çereziyle oturumu geri yükler. */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const qc = useQueryClient();
  const [ready, setReady] = React.useState(!!tokenStore.get());

  React.useEffect(() => {
    if (ready) return;
    refreshSession().then((ok) => (ok ? setReady(true) : router.replace(`/giris?next=${encodeURIComponent(pathname)}`)));
  }, [ready, router, pathname]);

  const { data: me, error } = useQuery<Me>({ queryKey: ['me'], queryFn: () => api.get('/auth/me'), enabled: ready, staleTime: 60_000 });

  React.useEffect(() => {
    if ((error as any)?.code === 'TFA_SETUP_REQUIRED') router.replace('/iki-adimli-dogrulama');
  }, [error, router]);

  const can = React.useCallback(
    (code: PermissionCode, min: PermissionScope = 'own') => {
      const s = me?.permissions[code];
      return !!s && SCOPE_RANK[s] >= SCOPE_RANK[min];
    },
    [me],
  );

  const logout = React.useCallback(async () => {
    await api.post('/auth/logout').catch(() => {});
    tokenStore.set(null);
    qc.clear();
    router.replace('/giris');
  }, [qc, router]);

  if (!ready || !me) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">Yükleniyor…</div>;
  }
  return <Ctx.Provider value={{ me, can, logout }}>{children}</Ctx.Provider>;
}
