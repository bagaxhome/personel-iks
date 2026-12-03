'use client';
import { useTranslations } from 'next-intl';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/input';
import { api, ApiError, tokenStore } from '@/lib/api';

function LoginForm() {
  const t = useTranslations();
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotp] = useState('');
  const [needTotp, setNeedTotp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.post('/auth/login', { email, password, totpCode: needTotp ? totpCode : undefined });
      tokenStore.set(res.accessToken);
      const next = params.get('next');
      router.replace(res.twoFactorSetupRequired ? '/iki-adimli-dogrulama' : next && next.startsWith('/') && !next.startsWith('//') ? next : '/');
    } catch (err) {
      const e = err as ApiError;
      if (e.code === 'TOTP_REQUIRED') setNeedTotp(true);
      else setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground">İK</div>
        <CardTitle className="text-xl">{t('auth.title')}</CardTitle>
        <CardDescription>{t('app.fullName')}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="space-y-4">
          <Field label={t('auth.email')}>
            <Input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} disabled={needTotp} />
          </Field>
          <Field label={t('auth.password')}>
            <Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} disabled={needTotp} />
          </Field>
          {needTotp && (
            <Field label={t('auth.totp')} hint={t('auth.totpHint')}>
              <Input inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} autoFocus required value={totpCode} onChange={(e) => setTotp(e.target.value)} />
            </Field>
          )}
          {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? '…' : t('auth.submit')}
          </Button>
          <p className="text-center text-xs text-muted-foreground">{t('auth.kvkk')}</p>
        </form>
      </CardContent>
    </Card>
  );
}

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <Suspense>
        <LoginForm />
      </Suspense>
    </main>
  );
}
