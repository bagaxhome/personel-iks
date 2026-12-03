'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/input';
import { api, ApiError, refreshSession, tokenStore } from '@/lib/api';

/** Rolü 2FA gerektiren ve henüz kurmamış kullanıcılar için zorunlu kurulum ekranı. */
export default function TwoFactorSetupPage() {
  const router = useRouter();
  const [setup, setSetup] = useState<{ qrDataUrl: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      if (!tokenStore.get() && !(await refreshSession())) return router.replace('/giris');
      try {
        setSetup(await api.post('/auth/2fa/setup'));
      } catch (e) {
        setError((e as ApiError).message);
      }
    })();
  }, [router]);

  async function enable(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await api.post('/auth/2fa/enable', { code });
      tokenStore.set(res.accessToken);
      router.replace('/');
    } catch (err) {
      setError((err as ApiError).message);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>İki adımlı doğrulamayı etkinleştirin</CardTitle>
          <CardDescription>
            Rolünüz için iki adımlı doğrulama zorunludur. Google Authenticator, Microsoft Authenticator gibi bir uygulamayla QR kodu okutun.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {setup && (
            <div className="flex flex-col items-center gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={setup.qrDataUrl} alt="2FA QR kodu" className="h-48 w-48 rounded bg-white p-2" />
              <code className="break-all rounded bg-muted px-2 py-1 text-xs">{setup.secret}</code>
            </div>
          )}
          <form onSubmit={enable} className="space-y-3">
            <Field label="Uygulamadaki 6 haneli kod">
              <Input inputMode="numeric" pattern="\d{6}" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value)} />
            </Field>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button type="submit" className="w-full">Etkinleştir</Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
