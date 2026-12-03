'use client';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { PageHeader } from '@/components/layout/shell';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';

/** Basit karşılama ekranı. Kapsamlı İK dashboard'u Faz 7'de. */
export default function HomePage() {
  const { me, can } = useAuth();
  const isHr = can('employee:view', 'team');
  const { data: active } = useQuery({ queryKey: ['stats', 'active'], queryFn: () => api.get('/employees?pageSize=1&status=ACTIVE'), enabled: isHr });
  const { data: all } = useQuery({ queryKey: ['stats', 'all'], queryFn: () => api.get('/employees?pageSize=1'), enabled: isHr });
  const { data: tree } = useQuery({ queryKey: ['org-tree'], queryFn: () => api.get('/org-units/tree'), enabled: can('organization:view') });
  const name = me?.employee ? me.employee.firstName : me?.email;

  return (
    <div>
      <PageHeader title={`Hoş geldiniz, ${name}`} description="İnsan Kaynakları ve Personel Takip Sistemi" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {isHr && (
          <Card>
            <CardHeader>
              <CardDescription>Aktif personel</CardDescription>
              <CardTitle className="text-3xl" data-testid="stat-active">{active?.total ?? '—'}</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">Toplam kayıt: {all?.total ?? '—'}</CardContent>
          </Card>
        )}
        {tree && (
          <Card>
            <CardHeader>
              <CardDescription>Departman</CardDescription>
              <CardTitle className="text-3xl">{tree.length}</CardTitle>
            </CardHeader>
            <CardContent className="text-sm">
              <Link href="/organizasyon" className="text-primary hover:underline">Organizasyon şemasını aç</Link>
            </CardContent>
          </Card>
        )}
        {me?.employeeId && (
          <Card>
            <CardHeader>
              <CardDescription>Self-servis</CardDescription>
              <CardTitle>Bilgilerim</CardTitle>
            </CardHeader>
            <CardContent className="text-sm">
              <Link href={`/personel/${me.employeeId}`} className="text-primary hover:underline">Özlük bilgilerimi görüntüle</Link>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
