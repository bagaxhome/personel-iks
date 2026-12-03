'use client';
import { Building2, ClipboardList, Home, KeyRound, LogOut, Menu, Network, ShieldCheck, UserCircle, Users, UsersRound } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';
import type { PermissionCode, PermissionScope } from '@iks/shared';

type Item = { href: string; label: string; icon: React.ComponentType<{ className?: string }>; perm?: PermissionCode; min?: PermissionScope };

export function AppShell({ children }: { children: React.ReactNode }) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const { me, can, logout } = useAuth();
  const [open, setOpen] = React.useState(false);

  const items: Item[] = [
    { href: '/', label: t('home'), icon: Home },
    { href: '/personel', label: t('employees'), icon: Users, perm: 'employee:view', min: 'team' },
    { href: '/organizasyon', label: t('organization'), icon: Network, perm: 'organization:view' },
    { href: '/kadro', label: t('headcount'), icon: Building2, perm: 'organization:view', min: 'company' },
    { href: '/profilim', label: t('profile'), icon: UserCircle },
    { href: '/yonetim/kullanicilar', label: t('users'), icon: UsersRound, perm: 'user:view' },
    { href: '/yonetim/roller', label: t('roles'), icon: KeyRound, perm: 'role:view' },
    { href: '/denetim', label: t('audit'), icon: ClipboardList, perm: 'audit:view' },
    { href: '/guvenlik', label: t('security'), icon: ShieldCheck },
  ];
  const visible = items.filter((i) => !i.perm || can(i.perm, i.min));
  const active = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href));
  const name = me?.employee ? `${me.employee.firstName} ${me.employee.lastName}` : me?.email;

  const nav = (
    <nav className="flex flex-col gap-1 p-3">
      {visible.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          onClick={() => setOpen(false)}
          className={cn('flex items-center gap-3 rounded-md px-3 py-2 text-sm hover:bg-accent', active(i.href) && 'bg-accent font-medium text-primary')}
        >
          <i.icon className="h-4 w-4" />
          {i.label}
        </Link>
      ))}
    </nav>
  );

  return (
    <div className="flex min-h-screen">
      <aside className="hidden w-60 shrink-0 border-r bg-card md:block">
        <div className="flex h-14 items-center gap-2 border-b px-5 font-semibold">
          <span className="flex h-7 w-7 items-center justify-center rounded bg-primary text-xs text-primary-foreground">İK</span> İKYS
        </div>
        {nav}
      </aside>
      {open && (
        <div className="fixed inset-0 z-40 bg-black/40 md:hidden" onClick={() => setOpen(false)}>
          <aside className="h-full w-64 bg-card" onClick={(e) => e.stopPropagation()}>
            {nav}
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b bg-card px-4">
          <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setOpen(true)} aria-label="Menü">
            <Menu />
          </Button>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="hidden text-muted-foreground sm:inline" data-testid="current-user">{name}</span>
            <Button variant="outline" size="sm" onClick={logout}>
              <LogOut /> {t('logout')}
            </Button>
          </div>
        </header>
        <main className="min-w-0 flex-1 p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
