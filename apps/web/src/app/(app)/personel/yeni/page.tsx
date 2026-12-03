'use client';
import { useQueryClient } from '@tanstack/react-query';
import { BLOOD_TYPES, EMPLOYMENT_TYPES, GENDERS, IDENTITY_TYPES, MARITAL_STATUSES, MILITARY_STATUSES } from '@iks/shared';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { AssignmentFields, type AssignmentValue } from '@/features/employees/assignment-fields';
import { PageHeader } from '@/components/layout/shell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/input';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';

const today = new Date().toISOString().slice(0, 10);
const opts = (o: Record<string, string>) => Object.entries(o).map(([k, v]) => <option key={k} value={k}>{v}</option>);

export default function NewEmployeePage() {
  const router = useRouter();
  const qc = useQueryClient();
  const { can } = useAuth();
  const [f, setF] = useState<Record<string, string>>({ identityType: 'TCKN', gender: 'FEMALE', employmentType: 'FULL_TIME', hireDate: today, nationality: 'TR' });
  const [assignment, setAssignment] = useState<AssignmentValue>({ companyId: '', branchId: '', orgUnitId: '', positionId: '', validFrom: today });
  const [salary, setSalary] = useState('');
  const [createUser, setCreateUser] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [account, setAccount] = useState<{ id: string; email: string; temporaryPassword: string } | null>(null);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const nn = (v?: string) => (v ? v : undefined);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErrors({});
    setError(null);
    try {
      const res = await api.post('/employees', {
        ...Object.fromEntries(Object.entries(f).map(([k, v]) => [k, nn(v)])),
        disabilityDegree: f.disabilityDegree ? Number(f.disabilityDegree) : undefined,
        assignment: { ...assignment, validFrom: assignment.validFrom || f.hireDate },
        salary: salary ? { grossAmount: Number(salary), validFrom: f.hireDate } : undefined,
        createUserAccount: createUser && !!f.workEmail,
      });
      qc.invalidateQueries({ queryKey: ['employees'] });
      if (res.userAccount) setAccount({ id: res.id, ...res.userAccount });
      else router.push(`/personel/${res.id}`);
    } catch (err) {
      const ae = err as ApiError;
      setErrors(ae.fieldErrors());
      setError(ae.message);
    }
  }

  return (
    <form onSubmit={submit}>
      <PageHeader title="Yeni personel" actions={<Button type="submit">Kaydet</Button>} />
      {error && <p role="alert" className="mb-4 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Kimlik bilgileri</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Ad" error={errors.firstName}><Input required value={f.firstName ?? ''} onChange={set('firstName')} /></Field>
            <Field label="Soyad" error={errors.lastName}><Input required value={f.lastName ?? ''} onChange={set('lastName')} /></Field>
            <Field label="Kimlik türü"><Select value={f.identityType} onChange={set('identityType')}>{opts(IDENTITY_TYPES)}</Select></Field>
            <Field label="Kimlik no" error={errors.nationalId}><Input required inputMode="numeric" value={f.nationalId ?? ''} onChange={set('nationalId')} /></Field>
            <Field label="Doğum tarihi" error={errors.birthDate}><Input type="date" required value={f.birthDate ?? ''} onChange={set('birthDate')} /></Field>
            <Field label="Doğum yeri"><Input value={f.birthPlace ?? ''} onChange={set('birthPlace')} /></Field>
            <Field label="Cinsiyet"><Select value={f.gender} onChange={set('gender')}>{opts(GENDERS)}</Select></Field>
            <Field label="Medeni durum"><Select value={f.maritalStatus ?? ''} onChange={set('maritalStatus')}><option value="">—</option>{opts(MARITAL_STATUSES)}</Select></Field>
            <Field label="Kan grubu"><Select value={f.bloodType ?? ''} onChange={set('bloodType')}><option value="">—</option>{opts(BLOOD_TYPES)}</Select></Field>
            <Field label="Askerlik durumu"><Select value={f.militaryStatus ?? ''} onChange={set('militaryStatus')}><option value="">—</option>{opts(MILITARY_STATUSES)}</Select></Field>
            <Field label="Engellilik oranı (%)" error={errors.disabilityDegree}><Input type="number" min={0} max={100} value={f.disabilityDegree ?? ''} onChange={set('disabilityDegree')} /></Field>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>İletişim</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Telefon" error={errors.phone}><Input value={f.phone ?? ''} onChange={set('phone')} placeholder="05xx xxx xx xx" /></Field>
            <Field label="İş e-postası" error={errors.workEmail}><Input type="email" value={f.workEmail ?? ''} onChange={set('workEmail')} /></Field>
            <Field label="Kişisel e-posta" error={errors.personalEmail}><Input type="email" value={f.personalEmail ?? ''} onChange={set('personalEmail')} /></Field>
            <Field label="İl"><Input value={f.city ?? ''} onChange={set('city')} /></Field>
            <div className="sm:col-span-2"><Field label="Adres"><Input value={f.address ?? ''} onChange={set('address')} /></Field></div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>İş bilgileri</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="İşe giriş tarihi" error={errors.hireDate}><Input type="date" required value={f.hireDate} onChange={(e) => { setF({ ...f, hireDate: e.target.value }); setAssignment({ ...assignment, validFrom: e.target.value }); }} /></Field>
              <Field label="Çalışma şekli"><Select value={f.employmentType} onChange={set('employmentType')}>{opts(EMPLOYMENT_TYPES)}</Select></Field>
              <Field label="SGK sicil no"><Input value={f.sgkNo ?? ''} onChange={set('sgkNo')} /></Field>
              <Field label="Sicil no" hint="Boş bırakılırsa otomatik verilir"><Input value={f.employeeNo ?? ''} onChange={set('employeeNo')} /></Field>
            </div>
            <AssignmentFields value={assignment} onChange={setAssignment} errors={errors} prefix="assignment." />
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Ücret ve hesap</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {can('field:salary:update') ? (
              <Field label="Brüt aylık maaş (TL)" error={errors['salary.grossAmount']}><Input type="number" step="0.01" min={0} value={salary} onChange={(e) => setSalary(e.target.value)} /></Field>
            ) : (
              <p className="text-sm text-muted-foreground">Maaş girme yetkiniz yok; maaşı İK Yöneticisi tanımlar.</p>
            )}
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={createUser} onChange={(e) => setCreateUser(e.target.checked)} />
              İş e-postasıyla self-servis kullanıcı hesabı oluştur
            </label>
          </CardContent>
        </Card>
      </div>
      <Dialog open={!!account} onClose={() => router.push(`/personel/${account!.id}`)} title="Personel kaydedildi">
        <div className="space-y-3 text-sm">
          <p>Self-servis hesabı oluşturuldu. Geçici şifreyi personele güvenli bir kanaldan iletin; ilk girişte değiştirmesi istenecek.</p>
          <p>E-posta: <strong>{account?.email}</strong></p>
          <p>Geçici şifre: <code className="rounded bg-muted px-2 py-1">{account?.temporaryPassword}</code></p>
          <Button type="button" onClick={() => router.push(`/personel/${account!.id}`)}>Personel kartına git</Button>
        </div>
      </Dialog>
    </form>
  );
}
