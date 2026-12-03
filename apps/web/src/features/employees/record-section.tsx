'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/input';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { api, ApiError } from '@/lib/api';
import { formatDateTr } from '@/lib/format';

export interface RecordField {
  key: string;
  label: string;
  type?: 'text' | 'date' | 'number' | 'select' | 'checkbox' | 'list';
  options?: Record<string, string> | readonly string[];
  required?: boolean;
  hideInTable?: boolean;
}

const display = (f: RecordField, v: any) => {
  if (v === null || v === undefined || v === '') return '—';
  if (f.type === 'date') return formatDateTr(v);
  if (f.type === 'checkbox') return v ? 'Evet' : 'Hayır';
  if (f.type === 'list') return (v as string[]).join(', ');
  if (f.type === 'select' && f.options && !Array.isArray(f.options)) return (f.options as Record<string, string>)[v] ?? v;
  return String(v);
};

/** Personel alt kayıtları (eğitim, aile, banka...) için genel liste + ekleme formu. */
export function RecordSection({ employeeId, resource, title, fields, canEdit }: { employeeId: string; resource: string; title: string; fields: RecordField[]; canEdit: boolean }) {
  const qc = useQueryClient();
  const key = ['employee', employeeId, resource];
  const { data, error } = useQuery({ queryKey: key, queryFn: () => api.get(`/employees/${employeeId}/${resource}`) });
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Record<string, any>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const add = useMutation({
    mutationFn: () => {
      const body: Record<string, any> = {};
      for (const f of fields) {
        const v = form[f.key];
        if (v === undefined || v === '') continue;
        body[f.key] = f.type === 'number' ? Number(v) : f.type === 'list' ? String(v).split(',').map((s) => s.trim()).filter(Boolean) : v;
      }
      return api.post(`/employees/${employeeId}/${resource}`, body);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: key });
      setOpen(false);
      setForm({});
    },
    onError: (e: ApiError) => {
      setErrors(e.fieldErrors());
      setFormError(e.message);
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/employees/${employeeId}/${resource}/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  });

  const cols = fields.filter((f) => !f.hideInTable);
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>{title}</CardTitle>
        {canEdit && (
          <Button size="sm" variant="outline" onClick={() => (setOpen(true), setErrors({}), setFormError(null))}>
            <Plus /> Ekle
          </Button>
        )}
      </CardHeader>
      <CardContent className="p-0">
        {error ? (
          <p className="p-5 text-sm text-muted-foreground">{(error as ApiError).message}</p>
        ) : (
          <Table>
            <THead>
              <TR>
                {cols.map((c) => <TH key={c.key}>{c.label}</TH>)}
                {canEdit && <TH className="w-10" />}
              </TR>
            </THead>
            <TBody>
              {data?.length === 0 && <TR><TD colSpan={cols.length + 1} className="text-center text-muted-foreground">Kayıt yok</TD></TR>}
              {data?.map((row: any) => (
                <TR key={row.id}>
                  {cols.map((c) => <TD key={c.key}>{display(c, row[c.key])}</TD>)}
                  {canEdit && (
                    <TD>
                      <Button variant="ghost" size="icon" aria-label="Sil" onClick={() => confirm('Kayıt silinsin mi?') && remove.mutate(row.id)}>
                        <Trash2 />
                      </Button>
                    </TD>
                  )}
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </CardContent>
      <Dialog open={open} onClose={() => setOpen(false)} title={`${title} — ekle`}>
        <form onSubmit={(e) => (e.preventDefault(), add.mutate())} className="grid gap-4 sm:grid-cols-2">
          {fields.map((f) => (
            <Field key={f.key} label={f.label} error={errors[f.key]} hint={f.type === 'list' ? 'Virgülle ayırın' : undefined}>
              {f.type === 'select' ? (
                <Select required={f.required} value={form[f.key] ?? ''} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}>
                  <option value="">Seçin</option>
                  {(Array.isArray(f.options) ? f.options.map((o) => [o, o]) : Object.entries(f.options ?? {})).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </Select>
              ) : f.type === 'checkbox' ? (
                <input type="checkbox" className="h-4 w-4" checked={!!form[f.key]} onChange={(e) => setForm({ ...form, [f.key]: e.target.checked })} />
              ) : (
                <Input type={f.type === 'list' ? 'text' : f.type ?? 'text'} required={f.required} value={form[f.key] ?? ''} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
              )}
            </Field>
          ))}
          {formError && <p className="text-sm text-destructive sm:col-span-2">{formError}</p>}
          <div className="sm:col-span-2">
            <Button type="submit" disabled={add.isPending}>Kaydet</Button>
          </div>
        </form>
      </Dialog>
    </Card>
  );
}
