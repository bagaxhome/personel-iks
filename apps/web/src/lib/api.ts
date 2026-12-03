'use client';

/** Access token yalnızca bellekte tutulur (XSS ile localStorage'dan çalınamaz). Refresh token httpOnly çerezdedir. */
let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;
const listeners = new Set<() => void>();

export const tokenStore = {
  get: () => accessToken,
  set: (t: string | null) => {
    accessToken = t;
    listeners.forEach((l) => l());
  },
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly body: any,
  ) {
    super(message);
  }
  get code(): string | undefined {
    return this.body?.code;
  }
  fieldErrors(): Record<string, string> {
    return Object.fromEntries((this.body?.errors ?? []).map((e: any) => [e.path, e.message]));
  }
}

export async function refreshSession(): Promise<boolean> {
  refreshing ??= fetch('/api/auth/refresh', { method: 'POST', credentials: 'same-origin' })
    .then(async (r) => {
      if (!r.ok) {
        tokenStore.set(null);
        return false;
      }
      tokenStore.set((await r.json()).accessToken);
      return true;
    })
    .catch(() => false)
    .finally(() => (refreshing = null));
  return refreshing;
}

type Opts = Omit<RequestInit, 'body'> & { body?: unknown; raw?: boolean };

export async function apiFetch<T = any>(path: string, opts: Opts = {}, retry = true): Promise<T> {
  const headers = new Headers(opts.headers);
  if (accessToken) headers.set('authorization', `Bearer ${accessToken}`);
  let body: BodyInit | undefined;
  if (opts.body instanceof FormData) body = opts.body;
  else if (opts.body !== undefined) {
    headers.set('content-type', 'application/json');
    body = JSON.stringify(opts.body);
  }
  const res = await fetch(`/api${path}`, { ...opts, headers, body, credentials: 'same-origin' });
  if (res.status === 401 && retry && !path.startsWith('/auth/login')) {
    if (await refreshSession()) return apiFetch<T>(path, opts, false);
    if (typeof window !== 'undefined' && !location.pathname.startsWith('/giris')) location.href = `/giris?next=${encodeURIComponent(location.pathname)}`;
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const message = Array.isArray(data.message) ? data.message.join(', ') : data.message;
    throw new ApiError(res.status, message || 'İstek başarısız oldu', data);
  }
  if (opts.raw) return res as any;
  if (res.status === 204) return undefined as T;
  return res.json();
}

export const api = {
  get: <T = any>(p: string) => apiFetch<T>(p),
  post: <T = any>(p: string, body?: unknown) => apiFetch<T>(p, { method: 'POST', body }),
  patch: <T = any>(p: string, body?: unknown) => apiFetch<T>(p, { method: 'PATCH', body }),
  put: <T = any>(p: string, body?: unknown) => apiFetch<T>(p, { method: 'PUT', body }),
  delete: <T = any>(p: string) => apiFetch<T>(p, { method: 'DELETE' }),
};

/** Dosya indirme (Excel vb.) */
export async function download(path: string, fallbackName: string) {
  const res: Response = await apiFetch(path, { raw: true });
  const blob = await res.blob();
  const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? fallbackName;
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  URL.revokeObjectURL(url);
}

export function qs(params: Record<string, unknown>) {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') s.set(k, String(v));
  const str = s.toString();
  return str ? `?${str}` : '';
}
