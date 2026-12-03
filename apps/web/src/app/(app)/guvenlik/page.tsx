'use client';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { PageHeader } from '@/components/layout/shell';
import { Button } from '@/components/ui/button';
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/input';
import { api, ApiError, tokenStore } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export default function SecurityPage() {
  const { me } = useAuth();
  const qc = useQueryClient();
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [setup, setSetup] = useState<{ qrDataUrl: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [disable, setDisable] = useState({ password: '', code: '' });
  const [tfaMsg, setTfaMsg] = useState<string | null>(null);

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/auth/change-password', pw);
      setPw({ currentPassword: '', newPassword: '' });
      setPwMsg({ ok: true, text: 'Şifreniz değiştirildi' });
    } catch (err) {
      const ae = err as ApiError;
      setPwMsg({ ok: false, text: Object.values(ae.fieldErrors())[0] ?? ae.message });
    }
  };
  const enable = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.post('/auth/2fa/enable', { code });
      tokenStore.set(res.accessToken);
      setSetup(null);
      qc.invalidateQueries({ queryKey: ['me'] });
    } catch (err) {
      setTfaMsg((err as ApiError).message);
    }
  };
  const doDisable = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/auth/2fa/disable', disable);
      qc.invalidateQueries({ queryKey: ['me'] });
    } catch (err) {
      setTfaMsg((err as ApiError).message);
    }
  };

  return (
    <div className="max-w-2xl space-y-4">
      <PageHeader title="Güvenlik" description={me?.email} />
      {me?.mustChangePassword && <p className="rounded-md bg-amber-500/15 px-3 py-2 text-sm">Geçici şifreyle giriş yaptınız; lütfen şifrenizi değiştirin.</p>}
      <Card>
        <CardHeader><CardTitle>Şifre değiştir</CardTitle><CardDescription>En az 10 karakter; büyük harf, küçük harf ve rakam içermeli.</CardDescription></CardHeader>
        <CardContent>
          <form onSubmit={changePassword} className="space-y-3">
            <Field label="Mevcut şifre"><Input type="password" autoComplete="current-password" required value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} /></Field>
            <Field label="Yeni şifre"><Input type="password" autoComplete="new-password" required value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} /></Field>
            {pwMsg && <p className={pwMsg.ok ? 'text-sm text-emerald-600' : 'text-sm text-destructive'}>{pwMsg.text}</p>}
            <Button type="submit">Değiştir</Button>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2"><CardTitle>İki adımlı doğrulama (TOTP)</CardTitle>{me?.totpEnabled ? <Badge tone="success">Açık</Badge> : <Badge tone="muted">Kapalı</Badge>}</div>
        </CardHeader>
        <CardContent className="space-y-3">
          {!me?.totpEnabled && !setup && <Button onClick={async () => setSetup(await api.post('/auth/2fa/setup'))}>Etkinleştir</Button>}
          {setup && (
            <form onSubmit={enable} className="space-y-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={setup.qrDataUrl} alt="QR" className="h-44 w-44 rounded bg-white p-2" />
              <code className="block break-all text-xs">{setup.secret}</code>
              <Field label="Uygulamadaki kod"><Input inputMode="numeric" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value)} /></Field>
              <Button type="submit">Doğrula ve etkinleştir</Button>
            </form>
          )}
          {me?.totpEnabled && (
            <form onSubmit={doDisable} className="grid gap-3 sm:grid-cols-3 sm:items-end">
              <Field label="Şifre"><Input type="password" required value={disable.password} onChange={(e) => setDisable({ ...disable, password: e.target.value })} /></Field>
              <Field label="Kod"><Input inputMode="numeric" maxLength={6} required value={disable.code} onChange={(e) => setDisable({ ...disable, code: e.target.value })} /></Field>
              <Button type="submit" variant="outline">Devre dışı bırak</Button>
            </form>
          )}
          {tfaMsg && <p className="text-sm text-destructive">{tfaMsg}</p>}
        </CardContent>
      </Card>
    </div>
  );
}
