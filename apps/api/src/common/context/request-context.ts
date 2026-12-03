import { AsyncLocalStorage } from 'async_hooks';

export interface RequestContextStore {
  requestId?: string;
  userId?: string;
  ip?: string;
  userAgent?: string;
}

export const requestContext = new AsyncLocalStorage<RequestContextStore>();

export const currentContext = (): RequestContextStore => requestContext.getStore() ?? {};
