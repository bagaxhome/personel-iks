'use client';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { PageHeader } from '@/components/layout/shell';
import { Pagination } from '@/components/pagination';
import { Badge, Card } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { api, qs } from '@/lib/api';
import { formatDateTimeTr } from '@/lib/format';

const ACTIONS = ['CREATE', 'UPDATE', 'DELETE', 'LOGIN', 'LOGIN_FAILED', 'LOGOUT', 'ACCOUNT_LOCKED', 'EXPORT', 'IMPORT', 'VIEW_SENSITIVE', 'REFRESH_TOKEN_REUSE'];
const ENTITIES = ['Employee', 'EmploymentAssignment', 'SalaryRecord', 'BankAccount', 'FamilyMember', 'OrgUnit', 'Branch', 'Position', 'HeadcountSlot', 'User', 'Role', 'RolePermission', 'UserRole'];

const short = (v: unknown) => {
  if (v === null || v === undefined) return '—';
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return s.length > 60 ? `${s.slice(0, 60)}…` : s;
};

export default function AuditPage() {
  const [f, setF] = useState({ action: '', entity: '', entityId: '', from: '', to: '' });
  const [page, setPage] = useState(1);
  const params = { ...f, page, pageSize: 30 };
  const { data } = useQuery({ queryKey: ['audit', params], queryFn: () => api.get(`/audit-logs${qs(params)}`), placeholderData: keepPreviousData });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => (setF({ ...f, [k]: e.target.value }), setPage(1));
  return (
    <div>
      <PageHeader title="Denetim kaydı" description="Kim, ne zaman, hangi kaydı değiştirdi (eski / yeni değer). Kayıtlar değiştirilemez ve silinemez." />
      <Card>
        <div className="grid gap-2 border-b p-3 sm:grid-cols-5">
          <Select value={f.action} onChange={set('action')} aria-label="İşlem"><option value="">Tüm işlemler</option>{ACTIONS.map((a) => <option key={a}>{a}</option>)}</Select>
          <Select value={f.entity} onChange={set('entity')} aria-label="Kayıt türü"><option value="">Tüm kayıtlar</option>{ENTITIES.map((a) => <option key={a}>{a}</option>)}</Select>
          <Input placeholder="Kayıt kimliği" value={f.entityId} onChange={set('entityId')} />
          <Input type="date" value={f.from} onChange={set('from')} aria-label="Başlangıç" />
          <Input type="date" value={f.to} onChange={set('to')} aria-label="Bitiş" />
        </div>
        <Table>
          <THead><TR><TH>Zaman</TH><TH>Kullanıcı</TH><TH>İşlem</TH><TH>Kayıt</TH><TH>Değişiklik</TH><TH>IP</TH></TR></THead>
          <TBody>
            {data?.items.map((l: any) => (
              <TR key={l.id}>
                <TD className="whitespace-nowrap">{formatDateTimeTr(l.createdAt)}</TD>
                <TD>{l.user?.name ?? '—'}</TD>
                <TD><Badge tone={l.action.includes('FAIL') || l.action.includes('LOCK') || l.action.includes('REUSE') ? 'danger' : l.action === 'DELETE' ? 'warning' : 'muted'}>{l.action}</Badge></TD>
                <TD className="text-xs">{l.entity}<div className="font-mono text-muted-foreground">{l.entityId?.slice(0, 8)}</div></TD>
                <TD className="max-w-md text-xs">
                  {l.after && typeof l.after === 'object' && !Array.isArray(l.after)
                    ? Object.keys(l.after).slice(0, 5).map((k) => (
                        <div key={k} className="truncate"><span className="text-muted-foreground">{k}:</span> {short(l.before?.[k])} → {short(l.after[k])}</div>
                      ))
                    : short(l.after ?? l.before)}
                </TD>
                <TD className="font-mono text-xs">{l.ip}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
        {data && <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onChange={setPage} />}
      </Card>
    </div>
  );
}
