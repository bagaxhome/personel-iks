'use client';
import { useQueryClient } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { apiFetch, api, ApiError, download } from '@/lib/api';

export function ImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [job, setJob] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!job || job.status === 'COMPLETED' || job.status === 'FAILED') return;
    const h = setInterval(async () => setJob(await api.get(`/employees/import/${job.id}`)), 1500);
    return () => clearInterval(h);
  }, [job]);

  useEffect(() => {
    if (job?.status === 'COMPLETED') qc.invalidateQueries({ queryKey: ['employees'] });
  }, [job?.status, qc]);

  async function upload() {
    if (!file) return;
    setError(null);
    const fd = new FormData();
    fd.append('file', file);
    try {
      setJob(await apiFetch('/employees/import', { method: 'POST', body: fd }));
    } catch (e) {
      setError((e as ApiError).message);
    }
  }

  const close = () => {
    setJob(null);
    setFile(null);
    onClose();
  };

  return (
    <Dialog open={open} onClose={close} title="Excel'den personel içe aktar" wide>
      <div className="space-y-4 text-sm">
        <p className="text-muted-foreground">
          Şablonu indirin, satırları doldurun ve yükleyin. Şube, birim ve pozisyon kodları Organizasyon ekranındaki kodlarla aynı olmalıdır.
          Hatalı satırlar kaydedilmez ve aşağıda listelenir.
        </p>
        <Button variant="outline" onClick={() => download('/employees/import/template', 'sablon.xlsx')}>
          <Download /> Şablonu indir
        </Button>
        <div className="flex items-center gap-2">
          <input type="file" accept=".xlsx" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <Button onClick={upload} disabled={!file || (job && !['COMPLETED', 'FAILED'].includes(job.status))}>Yükle</Button>
        </div>
        {error && <p className="text-destructive">{error}</p>}
        {job && (
          <div className="space-y-2 rounded-md border p-3">
            <p>
              Durum: <strong>{{ PENDING: 'Sırada', PROCESSING: 'İşleniyor', COMPLETED: 'Tamamlandı', FAILED: 'Başarısız' }[job.status as string]}</strong>
              {job.totalRows > 0 && ` — ${job.successRows} / ${job.totalRows} satır kaydedildi`}
            </p>
            {job.errorReport?.length > 0 && (
              <Table>
                <THead><TR><TH>Satır</TH><TH>Alan</TH><TH>Hata</TH></TR></THead>
                <TBody>
                  {job.errorReport.map((e: any, i: number) => (
                    <TR key={i}><TD>{e.row || '—'}</TD><TD>{e.field ?? ''}</TD><TD>{e.message}</TD></TR>
                  ))}
                </TBody>
              </Table>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
