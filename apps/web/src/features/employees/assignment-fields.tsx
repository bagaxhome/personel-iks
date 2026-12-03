'use client';
import { useEffect } from 'react';
import { Field, Input, Select } from '@/components/ui/input';
import { useOrgOptions } from './use-org';

export interface AssignmentValue {
  companyId: string;
  branchId: string;
  orgUnitId: string;
  positionId: string;
  managerEmployeeId?: string;
  validFrom: string;
  changeReason?: string;
}

export function AssignmentFields({ value, onChange, errors = {}, prefix = '', showReason }: {
  value: AssignmentValue;
  onChange: (v: AssignmentValue) => void;
  errors?: Record<string, string>;
  prefix?: string;
  showReason?: boolean;
}) {
  const org = useOrgOptions();
  const set = (k: keyof AssignmentValue) => (e: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>) => onChange({ ...value, [k]: e.target.value });
  const firstCompany = org.companies[0]?.id;
  useEffect(() => {
    if (!value.companyId && firstCompany) onChange({ ...value, companyId: firstCompany });
  }, [value, firstCompany, onChange]);
  const err = (k: string) => errors[`${prefix}${k}`];
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Şube" error={err('branchId')}>
        <Select value={value.branchId} onChange={set('branchId')} required>
          <option value="">Seçin</option>
          {org.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </Select>
      </Field>
      <Field label="Birim" error={err('orgUnitId')}>
        <Select value={value.orgUnitId} onChange={set('orgUnitId')} required>
          <option value="">Seçin</option>
          {org.units.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.code})</option>)}
        </Select>
      </Field>
      <Field label="Pozisyon" error={err('positionId')}>
        <Select value={value.positionId} onChange={set('positionId')} required>
          <option value="">Seçin</option>
          {org.positions.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
        </Select>
      </Field>
      <Field label="Geçerlilik başlangıcı" error={err('validFrom')}>
        <Input type="date" value={value.validFrom} onChange={set('validFrom')} required />
      </Field>
      {showReason && (
        <Field label="Değişiklik nedeni" error={err('changeReason')}>
          <Input value={value.changeReason ?? ''} onChange={set('changeReason')} placeholder="Terfi, birim değişikliği…" />
        </Field>
      )}
      <p className="text-xs text-muted-foreground sm:col-span-2">Bağlı yönetici, seçilen birimin (yoksa üst birimin) yöneticisi olarak atanır.</p>
    </div>
  );
}
