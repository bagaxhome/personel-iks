'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BLOOD_TYPES, EMPLOYEE_STATUSES, EMPLOYMENT_TYPES, GENDERS, IDENTITY_TYPES, MARITAL_STATUSES, MILITARY_STATUSES,
} from '@iks/shared';
import { Lock, Pencil } from 'lucide-react';
import { use, useState } from 'react';
import { AssignmentFields, type AssignmentValue } from '@/features/employees/assignment-fields';
import { RECORD_DEFS } from '@/features/employees/record-defs';
import { RecordSection } from '@/features/employees/record-section';
import { PageHeader } from '@/components/layout/shell';
import { Button } from '@/components/ui/button';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/input';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { api, ApiError, qs } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDateTimeTr, formatDateTr, formatTry, toInputDate } from '@/lib/format';
import { cn } from '@/lib/utils';

const TABS = [
  ['genel', 'Genel'],
  ['is', 'İş ve tarihçe'],
  ['ucret', 'Ücret ve banka'],
  ['aile', 'Aile ve iletişim'],
  ['egitim', 'Eğitim ve yetkinlik'],
  ['kayit', 'Değişiklik kaydı'],
] as const;

function Info({ label, value, locked }: { label: string; value?: React.ReactNode; locked?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 flex items-center gap-1 text-sm">
        {value === null || value === undefined || value === '' ? '—' : value}
        {locked && <Lock className="h-3 w-3 text-muted-foreground" aria-label="Yetkiniz kapsamında maskelendi" />}
      </dd>
    </div>
  );
}

export default function EmployeeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { me, can } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('genel');
  const { data: e, error } = useQuery({ queryKey: ['employee', id], queryFn: () => api.get(`/employees/${id}`) });
  const isSelf = me?.employeeId === id;
  const canEdit = can('employee:update', 'team') || (can('employee:update') && isSelf);
  const [edit, setEdit] = useState(false);
  const [assign, setAssign] = useState(false);
  const [salaryOpen, setSalaryOpen] = useState(false);
  const [terminate, setTerminate] = useState(false);

  if (error) return <p className="text-sm text-destructive">{(error as ApiError).message}</p>;
  if (!e) return <p className="text-sm text-muted-foreground">Yükleniyor…</p>;
  const a = e.currentAssignment;
  const refresh = () => qc.invalidateQueries({ queryKey: ['employee', id] });

  return (
    <div>
      <PageHeader
        title={e.fullName}
        description={`Sicil no ${e.employeeNo} · ${a?.position?.title ?? ''} · ${a?.orgUnit?.name ?? ''}`}
        actions={
          canEdit && !isSelf && (
            <>
              <Button variant="outline" onClick={() => setEdit(true)}><Pencil /> Düzenle</Button>
              {e.status !== 'TERMINATED' && <Button variant="outline" onClick={() => setAssign(true)}>Görev değişikliği</Button>}
              {e.status !== 'TERMINATED' && <Button variant="destructive" onClick={() => setTerminate(true)}>İşten çıkış</Button>}
            </>
          )
        }
      />
      <div className="mb-4 flex items-center gap-2">
        <Badge tone={e.status === 'ACTIVE' ? 'success' : e.status === 'TERMINATED' ? 'muted' : 'warning'}>{EMPLOYEE_STATUSES[e.status as keyof typeof EMPLOYEE_STATUSES]}</Badge>
        <Badge tone="muted">{EMPLOYMENT_TYPES[e.employmentType as keyof typeof EMPLOYMENT_TYPES]}</Badge>
      </div>
      <div className="mb-4 flex gap-1 overflow-x-auto border-b" role="tablist">
        {TABS.filter(([k]) => k !== 'kayit' || can('audit:view')).map(([k, label]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={cn('whitespace-nowrap border-b-2 px-3 py-2 text-sm', tab === k ? 'border-primary font-medium text-primary' : 'border-transparent text-muted-foreground hover:text-foreground')}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'genel' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader><CardTitle>Kimlik</CardTitle></CardHeader>
            <CardContent>
              <dl className="grid grid-cols-2 gap-4">
                <Info label={IDENTITY_TYPES[e.identityType as keyof typeof IDENTITY_TYPES]} value={<span className="font-mono">{e.nationalId}</span>} locked={e.nationalIdMasked} />
                <Info label="Doğum tarihi" value={formatDateTr(e.birthDate)} />
                <Info label="Doğum yeri" value={e.birthPlace} />
                <Info label="Cinsiyet" value={GENDERS[e.gender as keyof typeof GENDERS]} />
                <Info label="Medeni durum" value={MARITAL_STATUSES[e.maritalStatus as keyof typeof MARITAL_STATUSES]} />
                <Info label="Uyruk" value={e.nationality} />
                <Info label="Askerlik" value={MILITARY_STATUSES[e.militaryStatus as keyof typeof MILITARY_STATUSES]} />
                <Info label="Kan grubu" value={BLOOD_TYPES[e.bloodType as keyof typeof BLOOD_TYPES]} locked={!e.fieldAccess.health} />
                <Info label="Engellilik oranı" value={e.disabilityDegree ? `%${e.disabilityDegree}` : e.fieldAccess.health ? 'Yok' : null} locked={!e.fieldAccess.health} />
              </dl>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>İletişim</CardTitle></CardHeader>
            <CardContent>
              <dl className="grid grid-cols-2 gap-4">
                <Info label="Telefon" value={e.phone} />
                <Info label="İş e-postası" value={e.workEmail} />
                <Info label="Kişisel e-posta" value={e.personalEmail} />
                <Info label="İl / ilçe" value={[e.city, e.district].filter(Boolean).join(' / ')} />
                <div className="col-span-2"><Info label="Adres" value={e.address} locked={!e.fieldAccess.nationalId} /></div>
              </dl>
            </CardContent>
          </Card>
          <Card className="lg:col-span-2">
            <CardHeader><CardTitle>İş bilgileri</CardTitle></CardHeader>
            <CardContent>
              <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
                <Info label="İşe giriş" value={formatDateTr(e.hireDate)} />
                <Info label="Kıdem başlangıcı" value={formatDateTr(e.seniorityStartDate)} />
                <Info label="Şube" value={a?.branch?.name} />
                <Info label="Birim" value={a?.orgUnit?.name} />
                <Info label="Pozisyon" value={a?.position?.title} />
                <Info label="Bağlı yönetici" value={a?.manager ? `${a.manager.firstName} ${a.manager.lastName}` : null} />
                <Info label="Masraf merkezi" value={a?.costCenter ? `${a.costCenter.code} ${a.costCenter.name}` : null} />
                <Info label="SGK sicil no" value={e.sgkNo} locked={!e.fieldAccess.nationalId} />
                {e.terminationDate && <Info label="Çıkış tarihi" value={formatDateTr(e.terminationDate)} />}
              </dl>
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'is' && <AssignmentHistory id={id} />}

      {tab === 'ucret' && (
        <div className="space-y-4">
          <SalaryCard id={id} employee={e} canUpdate={can('field:salary:update') && !isSelf} onAdd={() => setSalaryOpen(true)} />
          <RecordSection employeeId={id} resource="bank-accounts" {...RECORD_DEFS['bank-accounts']} canEdit={canEdit && !isSelf} />
        </div>
      )}

      {tab === 'aile' && (
        <div className="space-y-4">
          {e.fieldAccess.family && <RecordSection employeeId={id} resource="family-members" {...RECORD_DEFS['family-members']} canEdit={canEdit && !isSelf} />}
          <RecordSection employeeId={id} resource="emergency-contacts" {...RECORD_DEFS['emergency-contacts']} canEdit={canEdit && !isSelf} />
        </div>
      )}

      {tab === 'egitim' && (
        <div className="space-y-4">
          {(['educations', 'certifications', 'languages', 'driving-licenses'] as const).map((r) => (
            <RecordSection key={r} employeeId={id} resource={r} {...RECORD_DEFS[r]} canEdit={canEdit && !isSelf} />
          ))}
        </div>
      )}

      {tab === 'kayit' && <AuditTrail id={id} />}

      <EditDialog open={edit} onClose={() => setEdit(false)} e={e} onSaved={refresh} />
      <AssignDialog open={assign} onClose={() => setAssign(false)} id={id} current={a} onSaved={refresh} />
      <SalaryDialog open={salaryOpen} onClose={() => setSalaryOpen(false)} id={id} onSaved={refresh} />
      <TerminateDialog open={terminate} onClose={() => setTerminate(false)} id={id} onSaved={refresh} />
    </div>
  );
}

function AssignmentHistory({ id }: { id: string }) {
  const { data } = useQuery({ queryKey: ['employee', id, 'assignments'], queryFn: () => api.get(`/employees/${id}/assignments`) });
  return (
    <Card>
      <CardHeader><CardTitle>Görev / birim / yönetici geçmişi</CardTitle></CardHeader>
      <CardContent className="p-0">
        <Table>
          <THead><TR><TH>Başlangıç</TH><TH>Bitiş</TH><TH>Birim</TH><TH>Pozisyon</TH><TH>Yönetici</TH><TH>Neden</TH></TR></THead>
          <TBody>
            {data?.map((r: any) => (
              <TR key={r.id}>
                <TD>{formatDateTr(r.validFrom)}</TD>
                <TD>{r.validTo ? formatDateTr(r.validTo) : <Badge tone="success">Güncel</Badge>}</TD>
                <TD>{r.orgUnit?.name}</TD>
                <TD>{r.position?.title}</TD>
                <TD>{r.manager ? `${r.manager.firstName} ${r.manager.lastName}` : '—'}</TD>
                <TD>{r.changeReason ?? '—'}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </CardContent>
    </Card>
  );
}

function SalaryCard({ id, employee, canUpdate, onAdd }: { id: string; employee: any; canUpdate: boolean; onAdd: () => void }) {
  const { data, error } = useQuery({ queryKey: ['employee', id, 'salaries'], queryFn: () => api.get(`/employees/${id}/salaries`), enabled: employee.fieldAccess.salary });
  if (!employee.fieldAccess.salary) {
    return (
      <Card><CardContent className="flex items-center gap-2 p-5 text-sm text-muted-foreground"><Lock className="h-4 w-4" /> Maaş bilgisi ayrı yetkiyle korunmaktadır.</CardContent></Card>
    );
  }
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>Maaş geçmişi</CardTitle>
        {canUpdate && <Button size="sm" variant="outline" onClick={onAdd}>Maaş değişikliği</Button>}
      </CardHeader>
      <CardContent className="p-0">
        {error && <p className="p-5 text-sm text-destructive">{(error as ApiError).message}</p>}
        <Table>
          <THead><TR><TH>Geçerlilik</TH><TH>Bitiş</TH><TH className="text-right">Brüt</TH><TH>Neden</TH></TR></THead>
          <TBody>
            {data?.map((s: any) => (
              <TR key={s.id}>
                <TD>{formatDateTr(s.validFrom)}</TD>
                <TD>{s.validTo ? formatDateTr(s.validTo) : <Badge tone="success">Güncel</Badge>}</TD>
                <TD className="text-right font-medium tabular-nums">{formatTry(s.grossAmount)}</TD>
                <TD>{s.reason ?? '—'}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </CardContent>
    </Card>
  );
}

function AuditTrail({ id }: { id: string }) {
  const { data } = useQuery({ queryKey: ['audit', 'Employee', id], queryFn: () => api.get(`/audit-logs${qs({ entityId: id, pageSize: 50 })}`) });
  return (
    <Card>
      <CardHeader><CardTitle>Kim, ne zaman, neyi değiştirdi</CardTitle></CardHeader>
      <CardContent className="p-0">
        <Table>
          <THead><TR><TH>Zaman</TH><TH>Kullanıcı</TH><TH>İşlem</TH><TH>Değişiklik</TH></TR></THead>
          <TBody>
            {data?.items.map((l: any) => (
              <TR key={l.id}>
                <TD className="whitespace-nowrap">{formatDateTimeTr(l.createdAt)}</TD>
                <TD>{l.user?.name ?? 'Sistem'}</TD>
                <TD><Badge tone="muted">{l.action}</Badge></TD>
                <TD className="text-xs">
                  {l.after && typeof l.after === 'object'
                    ? Object.keys(l.after).slice(0, 6).map((k) => (
                        <div key={k}><span className="text-muted-foreground">{k}:</span> {String(l.before?.[k] ?? '—')} → {String(l.after[k] ?? '—')}</div>
                      ))
                    : '—'}
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </CardContent>
    </Card>
  );
}

function useSave(onSaved: () => void, onClose: () => void) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const m = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => (onSaved(), onClose()),
    onError: (e: ApiError) => (setErrors(e.fieldErrors()), setError(e.message)),
  });
  return { errors, error, save: m.mutate, pending: m.isPending };
}

function EditDialog({ open, onClose, e, onSaved }: { open: boolean; onClose: () => void; e: any; onSaved: () => void }) {
  const [f, setF] = useState<Record<string, any>>({});
  const s = useSave(onSaved, onClose);
  const v = (k: string) => f[k] ?? e[k] ?? '';
  const set = (k: string) => (ev: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: ev.target.value });
  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    const body = Object.fromEntries(Object.entries(f).map(([k, val]) => [k, val === '' ? null : k === 'disabilityDegree' ? Number(val) : val]));
    s.save(() => api.patch(`/employees/${e.id}`, body));
  };
  return (
    <Dialog open={open} onClose={onClose} title="Personel bilgilerini düzenle" wide>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Ad" error={s.errors.firstName}><Input value={v('firstName')} onChange={set('firstName')} /></Field>
        <Field label="Soyad" error={s.errors.lastName}><Input value={v('lastName')} onChange={set('lastName')} /></Field>
        <Field label="Telefon" error={s.errors.phone}><Input value={v('phone')} onChange={set('phone')} /></Field>
        <Field label="İş e-postası" error={s.errors.workEmail}><Input type="email" value={v('workEmail')} onChange={set('workEmail')} /></Field>
        <Field label="Kişisel e-posta" error={s.errors.personalEmail}><Input type="email" value={v('personalEmail')} onChange={set('personalEmail')} /></Field>
        <Field label="Medeni durum"><Select value={v('maritalStatus')} onChange={set('maritalStatus')}><option value="">—</option>{Object.entries(MARITAL_STATUSES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
        <Field label="Çalışma şekli"><Select value={v('employmentType')} onChange={set('employmentType')}>{Object.entries(EMPLOYMENT_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
        <Field label="Doğum tarihi" error={s.errors.birthDate}><Input type="date" value={toInputDate(v('birthDate'))} onChange={set('birthDate')} /></Field>
        {e.fieldAccess.nationalId && <Field label="Adres"><Input value={v('address')} onChange={set('address')} /></Field>}
        {e.fieldAccess.nationalId && <Field label="SGK sicil no"><Input value={v('sgkNo')} onChange={set('sgkNo')} /></Field>}
        {e.fieldAccess.health && <Field label="Engellilik oranı (%)"><Input type="number" min={0} max={100} value={v('disabilityDegree')} onChange={set('disabilityDegree')} /></Field>}
        {e.fieldAccess.health && <Field label="Kan grubu"><Select value={v('bloodType')} onChange={set('bloodType')}><option value="">—</option>{Object.entries(BLOOD_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>}
        {s.error && <p className="text-sm text-destructive sm:col-span-2">{s.error}</p>}
        <div className="sm:col-span-2"><Button type="submit" disabled={s.pending}>Kaydet</Button></div>
      </form>
    </Dialog>
  );
}

function AssignDialog({ open, onClose, id, current, onSaved }: { open: boolean; onClose: () => void; id: string; current: any; onSaved: () => void }) {
  const [v, setV] = useState<AssignmentValue>({
    companyId: current?.companyId ?? '', branchId: current?.branchId ?? '', orgUnitId: current?.orgUnitId ?? '', positionId: current?.positionId ?? '',
    validFrom: new Date().toISOString().slice(0, 10), changeReason: '',
  });
  const s = useSave(onSaved, onClose);
  return (
    <Dialog open={open} onClose={onClose} title="Görev / birim değişikliği" wide>
      <form onSubmit={(e) => (e.preventDefault(), s.save(() => api.post(`/employees/${id}/assignments`, v)))} className="space-y-4">
        <AssignmentFields value={v} onChange={setV} errors={s.errors} showReason />
        <p className="text-xs text-muted-foreground">Mevcut atama, yeni başlangıçtan bir gün önce kapanır ve tarihçeye eklenir.</p>
        {s.error && <p className="text-sm text-destructive">{s.error}</p>}
        <Button type="submit" disabled={s.pending}>Kaydet</Button>
      </form>
    </Dialog>
  );
}

function SalaryDialog({ open, onClose, id, onSaved }: { open: boolean; onClose: () => void; id: string; onSaved: () => void }) {
  const qc = useQueryClient();
  const [v, setV] = useState({ grossAmount: '', validFrom: new Date().toISOString().slice(0, 10), reason: '' });
  const s = useSave(() => (onSaved(), qc.invalidateQueries({ queryKey: ['employee', id, 'salaries'] })), onClose);
  return (
    <Dialog open={open} onClose={onClose} title="Maaş değişikliği">
      <form onSubmit={(e) => (e.preventDefault(), s.save(() => api.post(`/employees/${id}/salaries`, { ...v, grossAmount: Number(v.grossAmount) })))} className="space-y-4">
        <Field label="Yeni brüt maaş (TL)" error={s.errors.grossAmount}><Input type="number" step="0.01" required value={v.grossAmount} onChange={(e) => setV({ ...v, grossAmount: e.target.value })} /></Field>
        <Field label="Geçerlilik başlangıcı" error={s.errors.validFrom}><Input type="date" required value={v.validFrom} onChange={(e) => setV({ ...v, validFrom: e.target.value })} /></Field>
        <Field label="Neden"><Input value={v.reason} onChange={(e) => setV({ ...v, reason: e.target.value })} placeholder="Yıllık zam, terfi…" /></Field>
        {s.error && <p className="text-sm text-destructive">{s.error}</p>}
        <Button type="submit" disabled={s.pending}>Kaydet</Button>
      </form>
    </Dialog>
  );
}

function TerminateDialog({ open, onClose, id, onSaved }: { open: boolean; onClose: () => void; id: string; onSaved: () => void }) {
  const [v, setV] = useState({ terminationDate: new Date().toISOString().slice(0, 10), reason: '' });
  const s = useSave(onSaved, onClose);
  return (
    <Dialog open={open} onClose={onClose} title="İşten çıkış">
      <form onSubmit={(e) => (e.preventDefault(), s.save(() => api.post(`/employees/${id}/terminate`, v)))} className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Personel &quot;Ayrıldı&quot; durumuna alınır, ataması kapanır ve kullanıcı hesabı pasifleşir. SGK çıkış kodu, kıdem/ihbar hesabı ve çıkış kontrol listesi Faz 5&apos;te eklenecek.
        </p>
        <Field label="Çıkış tarihi" error={s.errors.terminationDate}><Input type="date" required value={v.terminationDate} onChange={(e) => setV({ ...v, terminationDate: e.target.value })} /></Field>
        <Field label="Açıklama"><Input value={v.reason} onChange={(e) => setV({ ...v, reason: e.target.value })} /></Field>
        {s.error && <p className="text-sm text-destructive">{s.error}</p>}
        <Button type="submit" variant="destructive" disabled={s.pending}>Çıkışı kaydet</Button>
      </form>
    </Dialog>
  );
}
