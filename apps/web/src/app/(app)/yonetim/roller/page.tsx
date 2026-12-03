'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PERMISSIONS, SCOPES, type PermissionScope } from '@iks/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { PageHeader } from '@/components/layout/shell';
import { Button } from '@/components/ui/button';
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/input';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';

const SCOPE_LABELS: Record<PermissionScope, string> = { own: 'Kendi', team: 'Ekibi', branch: 'Şubesi', company: 'Şirket', all: 'Tümü' };

export default function RolesPage() {
  const qc = useQueryClient();
  const { can } = useAuth();
  const { data: roles } = useQuery({ queryKey: ['roles'], queryFn: () => api.get('/roles') });
  const [editing, setEditing] = useState<any | null>(null);
  return (
    <div>
      <PageHeader
        title="Roller ve yetkiler"
        description="Yetkiler modül + işlem bazındadır; her yetki bir kapsamla (kendi, ekibi, şubesi, şirket) verilir. Maaş, TC, IBAN, sağlık gibi alanlar ayrı alan yetkileriyle korunur."
        actions={can('role:create') && <Button onClick={() => setEditing({ grants: [] })}><Plus /> Rol ekle</Button>}
      />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {roles?.map((r: any) => (
          <Card key={r.id}>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle>{r.name}</CardTitle>
                {r.isSystem && <Badge tone="muted">Sistem</Badge>}
              </div>
              <CardDescription>{r.description}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p className="text-muted-foreground">{r.permissions.length} yetki · {r._count.users} kullanıcı</p>
              {can('role:update') && <Button size="sm" variant="outline" onClick={() => setEditing(r)}>Yetkileri düzenle</Button>}
            </CardContent>
          </Card>
        ))}
      </div>
      {editing && <RoleDialog role={editing} onClose={() => setEditing(null)} onSaved={() => qc.invalidateQueries({ queryKey: ['roles'] })} />}
    </div>
  );
}

function RoleDialog({ role, onClose, onSaved }: { role: any; onClose: () => void; onSaved: () => void }) {
  const initial: Record<string, PermissionScope | ''> = Object.fromEntries(
    (role.permissions ?? []).map((p: any) => [p.permission.code, p.scope]),
  );
  const [grants, setGrants] = useState(initial);
  const [name, setName] = useState(role.name ?? '');
  const [code, setCode] = useState(role.code ?? '');
  const [description, setDescription] = useState(role.description ?? '');
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => {
      const body = { name, code, description, grants: Object.entries(grants).filter(([, s]) => s).map(([permission, scope]) => ({ permission, scope })) };
      return role.id ? api.put(`/roles/${role.id}`, body) : api.post('/roles', body);
    },
    onSuccess: () => (onSaved(), onClose()),
    onError: (e: ApiError) => setError(e.message),
  });
  const modules = Object.keys(PERMISSIONS).reduce<Record<string, string[]>>((acc, c) => {
    const m = c.split(':').slice(0, -1).join(':');
    (acc[m] ??= []).push(c);
    return acc;
  }, {});
  return (
    <Dialog open onClose={onClose} title={role.id ? `${role.name} — yetkiler` : 'Yeni rol'} wide>
      <form onSubmit={(e) => (e.preventDefault(), save.mutate())} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Ad"><Input required value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Kod" hint="Büyük harf ve alt çizgi"><Input required value={code} disabled={role.isSystem} onChange={(e) => setCode(e.target.value.toUpperCase())} /></Field>
          <Field label="Açıklama"><Input value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        </div>
        <Table>
          <THead><TR><TH>Yetki</TH><TH className="w-40">Kapsam</TH></TR></THead>
          <TBody>
            {Object.entries(modules).map(([m, codes]) =>
              codes.map((c, i) => (
                <TR key={c}>
                  <TD>
                    {i === 0 && <div className="text-xs font-semibold uppercase text-muted-foreground">{m}</div>}
                    {PERMISSIONS[c as keyof typeof PERMISSIONS]} <span className="font-mono text-xs text-muted-foreground">{c}</span>
                  </TD>
                  <TD>
                    <Select value={grants[c] ?? ''} onChange={(e) => setGrants({ ...grants, [c]: e.target.value as PermissionScope })} aria-label={c}>
                      <option value="">Yok</option>
                      {SCOPES.map((s) => <option key={s} value={s}>{SCOPE_LABELS[s]}</option>)}
                    </Select>
                  </TD>
                </TR>
              )),
            )}
          </TBody>
        </Table>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button type="submit" disabled={save.isPending}>Kaydet</Button>
      </form>
    </Dialog>
  );
}
