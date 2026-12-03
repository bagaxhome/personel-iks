'use client';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { PageHeader } from '@/components/layout/shell';
import { Pagination } from '@/components/pagination';
import { Button } from '@/components/ui/button';
import { Badge, Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/input';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { api, ApiError, qs } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDateTimeTr } from '@/lib/format';

export default function UsersPage() {
  const qc = useQueryClient();
  const { can } = useAuth();
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<any | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const { data } = useQuery({ queryKey: ['users', page, q], queryFn: () => api.get(`/users${qs({ page, q, pageSize: 20 })}`), placeholderData: keepPreviousData });
  const act = useMutation({
    mutationFn: ({ id, action }: { id: string; action: string }) => api.post(`/users/${id}/${action}`),
    onSuccess: (res: any) => {
      qc.invalidateQueries({ queryKey: ['users'] });
      setNotice(res?.temporaryPassword ? `Geçici şifre: ${res.temporaryPassword}` : 'İşlem tamamlandı');
    },
  });
  const locked = (u: any) => u.lockedUntil && new Date(u.lockedUntil) > new Date();

  return (
    <div>
      <PageHeader title="Kullanıcılar" actions={can('user:create') && <Button onClick={() => setEditing({})}><Plus /> Kullanıcı ekle</Button>} />
      {notice && <p className="mb-3 rounded-md bg-primary/10 px-3 py-2 text-sm">{notice}</p>}
      <Card>
        <div className="border-b p-3"><Input placeholder="E-posta ara…" value={q} onChange={(e) => (setQ(e.target.value), setPage(1))} /></div>
        <Table>
          <THead><TR><TH>E-posta</TH><TH>Personel</TH><TH>Roller</TH><TH>2FA</TH><TH>Son giriş</TH><TH>Durum</TH><TH /></TR></THead>
          <TBody>
            {data?.items.map((u: any) => (
              <TR key={u.id}>
                <TD className="font-medium">{u.email}</TD>
                <TD>{u.employee ? `${u.employee.firstName} ${u.employee.lastName}` : '—'}</TD>
                <TD className="space-x-1">{u.roles.map((r: any) => <Badge key={r.role.id} tone="muted">{r.role.name}</Badge>)}</TD>
                <TD>{u.totpEnabled ? <Badge tone="success">Açık</Badge> : <Badge tone="muted">Kapalı</Badge>}</TD>
                <TD className="whitespace-nowrap">{formatDateTimeTr(u.lastLoginAt) || '—'}</TD>
                <TD>{!u.isActive ? <Badge tone="muted">Pasif</Badge> : locked(u) ? <Badge tone="danger">Kilitli</Badge> : <Badge tone="success">Aktif</Badge>}</TD>
                <TD className="whitespace-nowrap text-right">
                  {can('user:update') && (
                    <>
                      <Button size="sm" variant="ghost" onClick={() => setEditing(u)}>Düzenle</Button>
                      {locked(u) && <Button size="sm" variant="ghost" onClick={() => act.mutate({ id: u.id, action: 'unlock' })}>Kilidi aç</Button>}
                      <Button size="sm" variant="ghost" onClick={() => confirm('Şifre sıfırlansın mı?') && act.mutate({ id: u.id, action: 'reset-password' })}>Şifre sıfırla</Button>
                      {u.totpEnabled && <Button size="sm" variant="ghost" onClick={() => confirm("2FA sıfırlansın mı?") && act.mutate({ id: u.id, action: 'reset-2fa' })}>2FA sıfırla</Button>}
                    </>
                  )}
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
        {data && <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onChange={setPage} />}
      </Card>
      {editing && <UserDialog user={editing} onClose={() => setEditing(null)} onSaved={(msg) => (qc.invalidateQueries({ queryKey: ['users'] }), setNotice(msg))} />}
    </div>
  );
}

function UserDialog({ user, onClose, onSaved }: { user: any; onClose: () => void; onSaved: (msg: string) => void }) {
  const { data: roles } = useQuery({ queryKey: ['roles'], queryFn: () => api.get('/roles') });
  const [email, setEmail] = useState(user.email ?? '');
  const [roleIds, setRoleIds] = useState<string[]>(user.roles?.map((r: any) => r.role.id) ?? []);
  const [isActive, setActive] = useState(user.isActive ?? true);
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => (user.id ? api.patch(`/users/${user.id}`, { email, roleIds, isActive }) : api.post('/users', { email, roleIds })),
    onSuccess: (res: any) => (onSaved(res?.temporaryPassword ? `Kullanıcı oluşturuldu. Geçici şifre: ${res.temporaryPassword}` : 'Kaydedildi'), onClose()),
    onError: (e: ApiError) => setError(e.message),
  });
  const toggle = (id: string) => setRoleIds((r) => (r.includes(id) ? r.filter((x) => x !== id) : [...r, id]));
  return (
    <Dialog open onClose={onClose} title={user.id ? 'Kullanıcıyı düzenle' : 'Yeni kullanıcı'}>
      <form onSubmit={(e) => (e.preventDefault(), save.mutate())} className="space-y-4">
        <Field label="E-posta"><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Roller</legend>
          {roles?.map((r: any) => (
            <label key={r.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={roleIds.includes(r.id)} onChange={() => toggle(r.id)} /> {r.name}
            </label>
          ))}
        </fieldset>
        {user.id && (
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={isActive} onChange={(e) => setActive(e.target.checked)} /> Aktif</label>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button type="submit" disabled={save.isPending}>Kaydet</Button>
      </form>
    </Dialog>
  );
}
