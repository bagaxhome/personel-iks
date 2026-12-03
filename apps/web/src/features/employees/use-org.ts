'use client';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

/** Formlarda kullanılan organizasyon listeleri. */
export function useOrgOptions() {
  const companies = useQuery({ queryKey: ['companies'], queryFn: () => api.get('/companies') });
  const branches = useQuery({ queryKey: ['branches', 'all'], queryFn: () => api.get('/branches?pageSize=200') });
  const units = useQuery({ queryKey: ['org-units'], queryFn: () => api.get('/org-units') });
  const positions = useQuery({ queryKey: ['positions', 'all'], queryFn: () => api.get('/positions?pageSize=200') });
  return {
    companies: (companies.data ?? []) as any[],
    branches: (branches.data?.items ?? []) as any[],
    units: (units.data ?? []) as any[],
    positions: (positions.data?.items ?? []) as any[],
  };
}
