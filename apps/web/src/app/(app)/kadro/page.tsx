'use client';
import { useQuery } from '@tanstack/react-query';
import { PageHeader } from '@/components/layout/shell';
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { api } from '@/lib/api';

export default function HeadcountPage() {
  const { data } = useQuery({ queryKey: ['headcount'], queryFn: () => api.get('/headcount-slots') });
  const sum = (k: string) => data?.reduce((a: number, r: any) => a + r[k], 0) ?? 0;
  return (
    <div>
      <PageHeader title="Kadro takibi" description="Birim ve pozisyon bazında planlanan, dolu ve boş kadrolar" />
      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        {[
          ['Planlanan', sum('plannedCount')],
          ['Dolu', sum('filledCount')],
          ['Boş', sum('vacantCount')],
        ].map(([l, v]) => (
          <Card key={l as string}>
            <CardHeader>
              <CardDescription>{l}</CardDescription>
              <CardTitle className="text-3xl tabular-nums">{v}</CardTitle>
            </CardHeader>
          </Card>
        ))}
      </div>
      <Card>
        <CardContent className="p-0">
          <Table>
            <THead><TR><TH>Birim</TH><TH>Pozisyon</TH><TH className="text-right">Planlanan</TH><TH className="text-right">Dolu</TH><TH className="text-right">Boş</TH><TH>Durum</TH></TR></THead>
            <TBody>
              {data?.map((r: any) => (
                <TR key={r.id}>
                  <TD>{r.orgUnit.name}</TD>
                  <TD>{r.position.title}</TD>
                  <TD className="text-right tabular-nums">{r.plannedCount}</TD>
                  <TD className="text-right tabular-nums">{r.filledCount}</TD>
                  <TD className="text-right tabular-nums">{r.vacantCount}</TD>
                  <TD>{r.overCount > 0 ? <Badge tone="danger">+{r.overCount} kadro üstü</Badge> : r.vacantCount > 0 ? <Badge tone="warning">Açık kadro</Badge> : <Badge tone="success">Tam</Badge>}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
