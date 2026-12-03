'use client';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from './ui/button';

export function Pagination({ page, totalPages, total, onChange }: { page: number; totalPages: number; total: number; onChange: (p: number) => void }) {
  const t = useTranslations('common');
  return (
    <div className="flex items-center justify-between gap-2 border-t px-3 py-2 text-sm text-muted-foreground">
      <span>{t('total', { count: total })}</span>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label={t('previous')}>
          <ChevronLeft />
        </Button>
        <span>{t('page', { page, total: totalPages })}</span>
        <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => onChange(page + 1)} aria-label={t('next')}>
          <ChevronRight />
        </Button>
      </div>
    </div>
  );
}
