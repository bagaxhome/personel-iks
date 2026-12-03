'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ORG_UNIT_TYPES } from '@iks/shared';
import { ChevronDown, ChevronRight, GripVertical, Pencil, Plus, Trash2, Users } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { PageHeader } from '@/components/layout/shell';
import { Button } from '@/components/ui/button';
import { Badge, Card, CardContent } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/input';
import { api, ApiError, qs } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';

interface Node {
  id: string;
  name: string;
  code: string;
  type: keyof typeof ORG_UNIT_TYPES;
  parentId: string | null;
  manager: { id: string; firstName: string; lastName: string } | null;
  employeeCount: number;
  plannedHeadcount: number;
  children: Node[];
}

const contains = (n: Node, id: string): boolean => n.id === id || n.children.some((c) => contains(c, id));

export default function OrganizationPage() {
  const qc = useQueryClient();
  const { can } = useAuth();
  const editable = can('organization:update', 'company');
  const { data: tree } = useQuery<Node[]>({ queryKey: ['org-tree'], queryFn: () => api.get('/org-units/tree') });
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<Partial<Node> | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['org-tree'] });
    qc.invalidateQueries({ queryKey: ['org-units'] });
  };
  const move = useMutation({
    mutationFn: ({ id, parentId }: { id: string; parentId: string | null }) => api.patch(`/org-units/${id}/move`, { parentId }),
    onSuccess: () => (refresh(), setMessage(null)),
    onError: (e: ApiError) => setMessage(e.message),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/org-units/${id}`),
    onSuccess: refresh,
    onError: (e: ApiError) => setMessage(e.message),
  });

  const findNode = (id: string, list = tree ?? []): Node | undefined => {
    for (const n of list) {
      if (n.id === id) return n;
      const f = findNode(id, n.children);
      if (f) return f;
    }
  };

  const onDrop = (targetId: string | null) => {
    if (!dragId) return;
    const dragged = findNode(dragId);
    if (dragged && targetId && contains(dragged, targetId)) {
      setMessage('Bir birim kendi alt birimine taşınamaz');
    } else if (dragged && dragged.parentId !== targetId) {
      move.mutate({ id: dragId, parentId: targetId });
    }
    setDragId(null);
    setDropTarget(null);
  };

  const render = (n: Node, depth: number) => {
    const isCollapsed = collapsed.has(n.id);
    return (
      <li key={n.id}>
        <div
          draggable={editable}
          onDragStart={(e) => (setDragId(n.id), e.dataTransfer.setData('text/plain', n.id))}
          onDragOver={(e) => (e.preventDefault(), setDropTarget(n.id))}
          onDragLeave={() => setDropTarget((t) => (t === n.id ? null : t))}
          onDrop={(e) => (e.preventDefault(), e.stopPropagation(), onDrop(n.id))}
          className={cn(
            'group flex items-center gap-2 rounded-md border bg-card px-2 py-2 text-sm',
            dropTarget === n.id && dragId !== n.id && 'border-primary ring-2 ring-primary/30',
            dragId === n.id && 'opacity-50',
          )}
          style={{ marginLeft: depth * 24 }}
          data-testid={`org-${n.code}`}
        >
          {editable && <GripVertical className="h-4 w-4 cursor-grab text-muted-foreground" />}
          <button
            className="text-muted-foreground"
            onClick={() => setCollapsed((s) => (s.has(n.id) ? (s.delete(n.id), new Set(s)) : new Set(s.add(n.id))))}
            aria-label={isCollapsed ? 'Genişlet' : 'Daralt'}
            disabled={!n.children.length}
          >
            {n.children.length ? isCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" /> : <span className="inline-block w-4" />}
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="font-medium">{n.name}</span>
              <Badge tone="muted">{n.code}</Badge>
              <Badge tone={n.type === 'DEPARTMENT' ? 'default' : 'muted'}>{ORG_UNIT_TYPES[n.type]}</Badge>
            </div>
            <div className="text-xs text-muted-foreground">
              Yönetici: {n.manager ? `${n.manager.firstName} ${n.manager.lastName}` : '—'}
            </div>
          </div>
          <Link href={`/personel${qs({ orgUnitId: n.id })}`} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-primary" title="Çalışan / kadro">
            <Users className="h-3.5 w-3.5" /> {n.employeeCount} / {n.plannedHeadcount}
          </Link>
          {editable && (
            <div className="flex opacity-60 group-hover:opacity-100">
              <Button variant="ghost" size="icon" aria-label="Alt birim ekle" onClick={() => setEditing({ parentId: n.id, type: 'UNIT' })}><Plus /></Button>
              <Button variant="ghost" size="icon" aria-label="Düzenle" onClick={() => setEditing(n)}><Pencil /></Button>
              <Button variant="ghost" size="icon" aria-label="Sil" onClick={() => confirm(`"${n.name}" silinsin mi?`) && remove.mutate(n.id)}><Trash2 /></Button>
            </div>
          )}
        </div>
        {!isCollapsed && n.children.length > 0 && <ul className="mt-1.5 space-y-1.5">{n.children.map((c) => render(c, depth + 1))}</ul>}
      </li>
    );
  };

  return (
    <div>
      <PageHeader
        title="Organizasyon şeması"
        description={editable ? 'Birimleri sürükleyip başka bir birimin üzerine bırakarak taşıyabilirsiniz. Sayılar: çalışan / kadro.' : 'Çalışan / kadro sayılarıyla birim ağacı.'}
        actions={editable && <Button onClick={() => setEditing({ parentId: null, type: 'DEPARTMENT' })}><Plus /> Departman ekle</Button>}
      />
      {message && <p role="alert" className="mb-3 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{message}</p>}
      <Card>
        <CardContent className="p-4">
          <ul className="space-y-1.5">{tree?.map((n) => render(n, 0))}</ul>
          {editable && (
            <div
              onDragOver={(e) => (e.preventDefault(), setDropTarget('root'))}
              onDrop={(e) => (e.preventDefault(), onDrop(null))}
              className={cn('mt-3 rounded-md border border-dashed p-3 text-center text-xs text-muted-foreground', dropTarget === 'root' && 'border-primary text-primary')}
            >
              En üst seviyeye taşımak için buraya bırakın
            </div>
          )}
        </CardContent>
      </Card>
      {editing && <UnitDialog unit={editing} onClose={() => setEditing(null)} onSaved={refresh} />}
    </div>
  );
}

function UnitDialog({ unit, onClose, onSaved }: { unit: Partial<Node>; onClose: () => void; onSaved: () => void }) {
  const { data: companies } = useQuery({ queryKey: ['companies'], queryFn: () => api.get('/companies') });
  const { data: managers } = useQuery({ queryKey: ['employees', 'managers'], queryFn: () => api.get('/employees?pageSize=200&status=ACTIVE&sort=firstName') });
  const [f, setF] = useState({ name: unit.name ?? '', code: unit.code ?? '', type: unit.type ?? 'UNIT', managerEmployeeId: unit.manager?.id ?? '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => {
      const body = { ...f, managerEmployeeId: f.managerEmployeeId || null };
      return unit.id ? api.patch(`/org-units/${unit.id}`, body) : api.post('/org-units', { ...body, companyId: companies?.[0]?.id, parentId: unit.parentId ?? null });
    },
    onSuccess: () => (onSaved(), onClose()),
    onError: (e: ApiError) => (setErrors(e.fieldErrors()), setError(e.message)),
  });
  return (
    <Dialog open onClose={onClose} title={unit.id ? 'Birimi düzenle' : 'Yeni birim'}>
      <form onSubmit={(e) => (e.preventDefault(), save.mutate())} className="space-y-4">
        <Field label="Ad" error={errors.name}><Input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Kod" error={errors.code}><Input required value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} /></Field>
        <Field label="Tür">
          <Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as any })}>
            {Object.entries(ORG_UNIT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        <Field label="Yönetici">
          <Select value={f.managerEmployeeId} onChange={(e) => setF({ ...f, managerEmployeeId: e.target.value })}>
            <option value="">—</option>
            {managers?.items.map((m: any) => <option key={m.id} value={m.id}>{m.fullName} — {m.position?.title}</option>)}
          </Select>
        </Field>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button type="submit" disabled={save.isPending}>Kaydet</Button>
      </form>
    </Dialog>
  );
}
