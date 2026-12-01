import { ApiError, readApiError } from './api-error.js';
/** Anything with a `parse` that throws on bad input, which every Zod schema is. */
export type Parser<T> = { parse: (value: unknown) => T };

export type QueryValue = string | number | boolean | readonly (string | number)[] | undefined;
export type Query = Record<string, QueryValue>;

export type ApiClientOptions = {
  /** Where `/v1` lives for a direct client, or `/api` for the web app, which goes through its own server. */
  baseUrl: string;
  /** Called for every request, so that a token that has been refreshed is picked up. */
  getHeaders?: () => Record<string, string> | Promise<Record<string, string>>;
  /**
   * Called when a request fails with UNAUTHENTICATED or TOKEN_EXPIRED. Returning `true` says the session was
   * renewed, and the request is sent once more.
   */
  onUnauthorized?: (error: ApiError) => boolean | Promise<boolean>;
  /** For tests, or a platform without a global `fetch`. */
  fetch?: typeof fetch;
};

export type RequestOptions = {
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  path: string;
  query?: Query | undefined;
  body?: unknown;
  signal?: AbortSignal | undefined;
};

/** What the endpoint groups are written against. */
export type HttpClient = {
  /** Sends the request and parses the JSON answer. */
  request: <T>(options: RequestOptions, schema: Parser<T>) => Promise<T>;
  /** Sends the request and expects no body. */
  send: (options: RequestOptions) => Promise<void>;
  /** Where a browser can fetch `path` itself, such as a download link. */
  url: (path: string, query?: Query) => string;
};

const RENEWABLE_CODES = new Set(['UNAUTHENTICATED', 'TOKEN_EXPIRED']);

function queryString(query: Query | undefined): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query ?? {})) {
    if (value === undefined) {
      continue;
    }
    for (const item of typeof value === 'object' ? value : [value]) {
      params.append(name, String(item));
    }
  }
  const text = params.toString();
  return text === '' ? '' : `?${text}`;
}

export function createHttpClient(options: ApiClientOptions): HttpClient {
  const base = options.baseUrl.replace(/\/+$/, '');
  const url = (path: string, query?: Query) => `${base}${path}${queryString(query)}`;

  async function attempt({ method, path, query, body, signal }: RequestOptions): Promise<Response> {
    const headers: Record<string, string> = { accept: 'application/json', ...(await options.getHeaders?.()) };
    if (body !== undefined) {
      headers['content-type'] = 'application/json';
    }
    const init: RequestInit = { method, headers };
    if (body !== undefined) {
      init.body = JSON.stringify(body);
    }
    if (signal) {
      init.signal = signal;
    }
    try {
      return await (options.fetch ?? globalThis.fetch)(url(path, query), init);
    } catch (cause) {
      // Cancelling is the caller's doing, not a failure of the network.
      if (signal?.aborted) {
        throw cause;
      }
      throw ApiError.network();
    }
  }

  async function execute(request: RequestOptions): Promise<Response> {
    let response = await attempt(request);
    if (response.ok) {
      return response;
    }
    let error = await readApiError(response);
    if (RENEWABLE_CODES.has(error.code) && response.status === 401 && options.onUnauthorized) {
      if (await options.onUnauthorized(error)) {
        response = await attempt(request);
        if (response.ok) {
          return response;
        }
        error = await readApiError(response);
      }
    }
    throw error;
  }

  return {
    url,
    async request(request, schema) {
      const response = await execute(request);
      try {
        return schema.parse(await response.json());
      } catch {
        throw ApiError.unexpectedBody(response.status);
      }
    },
    async send(request) {
      await execute(request);
    },
  };
}

/** A parser for a JSON array, for the endpoints that answer with one rather than a page. */
export function arrayOf<T>(item: Parser<T>): Parser<T[]> {
  return {
    parse(value) {
      if (!Array.isArray(value)) {
        throw new TypeError('Expected an array');
      }
      return value.map((element: unknown) => item.parse(element));
    },
  };
}
