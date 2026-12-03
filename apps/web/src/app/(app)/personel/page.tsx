'use client';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { EMPLOYEE_STATUSES, EMPLOYMENT_TYPES } from '@iks/shared';
import { ArrowDownUp, Download, Plus, Upload } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ImportDialog } from '@/features/employees/import-dialog';
import { PageHeader } from '@/components/layout/shell';
import { Pagination } from '@/components/pagination';
import { Button } from '@/components/ui/button';
import { Badge, Card } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { api, download, qs } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDateTr } from '@/lib/format';

const STATUS_TONE = { ACTIVE: 'success', ON_LEAVE: 'warning', TERMINATED: 'muted' } as const;

export default function EmployeesPage() {
  const t = useTranslations();
  const router = useRouter();
  const { can } = useAuth();
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({ orgUnitId: '', status: 'ACTIVE', employmentType: '' });
  const [sort, setSort] = useState<{ sort: string; order: 'asc' | 'desc' }>({ sort: 'lastName', order: 'asc' });
  const [page, setPage] = useState(1);
  const [importOpen, setImportOpen] = useState(false);

  useEffect(() => {
    const h = setTimeout(() => {
      setSearch(q);
      setPage(1);
    }, 300);
    return () => clearTimeout(h);
  }, [q]);

  const params = { q: search, ...filters, ...sort, page, pageSize: 20 };
  const { data, isLoading } = useQuery({ queryKey: ['employees', params], queryFn: () => api.get(`/employees${qs(params)}`), placeholderData: keepPreviousData });
  const { data: units } = useQuery({ queryKey: ['org-units'], queryFn: () => api.get('/org-units') });

  const sortBy = (field: string) => setSort((s) => ({ sort: field, order: s.sort === field && s.order === 'asc' ? 'desc' : 'asc' }));
  const SortTH = ({ field, children }: { field: string; children: React.ReactNode }) => (
    <TH>
      <button className="inline-flex items-center gap-1 uppercase" onClick={() => sortBy(field)}>
        {children} <ArrowDownUp className={`h-3 w-3 ${sort.sort === field ? 'text-primary' : 'opacity-40'}`} />
      </button>
    </TH>
  );

  return (
    <div>
      <PageHeader
        title={t('nav.employees')}
        actions={
          <>
            {can('employee:export') && (
              <Button variant="outline" onClick={() => download(`/employees/export${qs({ q: search, ...filters })}`, 'personel.xlsx')}>
                <Download /> {t('common.export')}
              </Button>
            )}
            {can('employee:import', 'company') && (
              <Button variant="outline" onClick={() => setImportOpen(true)}>
                <Upload /> {t('common.import')}
              </Button>
            )}
            {can('employee:create', 'company') && (
              <Link href="/personel/yeni">
                <Button>
                  <Plus /> {t('employee.new')}
                </Button>
              </Link>
            )}
          </>
        }
      />
      <Card>
        <div className="grid gap-2 border-b p-3 sm:grid-cols-4">
          <Input placeholder="Ad, soyad, sicil no veya e-posta ara…" value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('common.search')} />
          <Select value={filters.orgUnitId} onChange={(e) => (setFilters({ ...filters, orgUnitId: e.target.value }), setPage(1))} aria-label={t('employee.orgUnit')}>
            <option value="">Tüm birimler</option>
            {units?.map((u: any) => (
              <option key={u.id} value={u.id}>{u.name}</option>
            ))}
          </Select>
          <Select value={filters.status} onChange={(e) => (setFilters({ ...filters, status: e.target.value }), setPage(1))} aria-label={t('employee.status')}>
            <option value="">Tüm durumlar</option>
            {Object.entries(EMPLOYEE_STATUSES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <Select value={filters.employmentType} onChange={(e) => (setFilters({ ...filters, employmentType: e.target.value }), setPage(1))} aria-label={t('employee.employmentType')}>
            <option value="">Tüm çalışma şekilleri</option>
            {Object.entries(EMPLOYMENT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </div>
        <Table>
          <THead>
            <TR>
              <SortTH field="employeeNo">{t('employee.employeeNo')}</SortTH>
              <SortTH field="lastName">{t('employee.fullName')}</SortTH>
              <TH>{t('employee.orgUnit')}</TH>
              <TH>{t('employee.position')}</TH>
              <TH className="hidden lg:table-cell">{t('employee.branch')}</TH>
              <SortTH field="hireDate">{t('employee.hireDate')}</SortTH>
              <TH>{t('employee.status')}</TH>
            </TR>
          </THead>
          <TBody>
            {isLoading && (
              <TR><TD colSpan={7} className="text-center text-muted-foreground">{t('common.loading')}</TD></TR>
            )}
            {data?.items.length === 0 && (
              <TR><TD colSpan={7} className="text-center text-muted-foreground">{t('common.empty')}</TD></TR>
            )}
            {data?.items.map((e: any) => (
              <TR key={e.id} className="cursor-pointer" onClick={() => router.push(`/personel/${e.id}`)}>
                <TD className="font-mono text-xs">{e.employeeNo}</TD>
                <TD>
                  <Link href={`/personel/${e.id}`} className="font-medium hover:underline" onClick={(ev) => ev.stopPropagation()}>
                    {e.fullName}
                  </Link>
                  <div className="text-xs text-muted-foreground">{e.workEmail}</div>
                </TD>
                <TD>{e.orgUnit?.name}</TD>
                <TD>{e.position?.title}</TD>
                <TD className="hidden lg:table-cell">{e.branch?.name}</TD>
                <TD>{formatDateTr(e.hireDate)}</TD>
                <TD>
                  <Badge tone={STATUS_TONE[e.status as keyof typeof STATUS_TONE]}>{EMPLOYEE_STATUSES[e.status as keyof typeof EMPLOYEE_STATUSES]}</Badge>
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
        {data && <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onChange={setPage} />}
      </Card>
      <ImportDialog open={importOpen} onClose={() => setImportOpen(false)} />
    </div>
  );
}
