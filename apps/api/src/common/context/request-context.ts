import { AsyncLocalStorage } from 'node:async_hooks';

export type RequestContext = {
  requestId: string;
  /** Set once the request is authenticated. */
  userId?: string;
};

declare module 'node:http' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- augmentation needs an interface
  interface IncomingMessage {
    /** The same object `getRequestContext` returns, for code that runs outside the async context. */
    context?: RequestContext;
  }
}

const storage = new AsyncLocalStorage<RequestContext>();

export function runWithRequestContext(context: RequestContext, callback: () => void): void {
  storage.run(context, callback);
}

/** The context of the request being handled, or `undefined` outside one (startup, jobs). */
export function getRequestContext(): RequestContext | undefined {
  return storage.getStore();
}
