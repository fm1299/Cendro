import {
  type AuthResponse,
  authResponseSchema,
  type ForgotPasswordRequest,
  type LoginRequest,
  type RefreshResponse,
  refreshResponseSchema,
  type RegisterRequest,
  type ResetPasswordRequest,
  type SessionResponse,
  sessionResponseSchema,
} from '@expenses/shared';

import type { HttpClient } from '../http.js';

/** The API as a client that holds its own tokens sees it. */
export function authEndpoints(http: HttpClient) {
  return {
    register: (body: RegisterRequest): Promise<AuthResponse> =>
      http.request({ method: 'POST', path: '/auth/register', body }, authResponseSchema),
    login: (body: LoginRequest): Promise<AuthResponse> =>
      http.request({ method: 'POST', path: '/auth/login', body }, authResponseSchema),
    refresh: (refreshToken: string): Promise<RefreshResponse> =>
      http.request({ method: 'POST', path: '/auth/refresh', body: { refreshToken } }, refreshResponseSchema),
    logout: (refreshToken: string): Promise<void> =>
      http.send({ method: 'POST', path: '/auth/logout', body: { refreshToken } }),
    demo: (): Promise<AuthResponse> =>
      http.request({ method: 'POST', path: '/auth/demo' }, authResponseSchema),
    forgotPassword: (body: ForgotPasswordRequest): Promise<void> =>
      http.send({ method: 'POST', path: '/auth/password/forgot', body }),
    resetPassword: (body: ResetPasswordRequest): Promise<void> =>
      http.send({ method: 'POST', path: '/auth/password/reset', body }),
  };
}

/**
 * Signing in through the web app's server. It keeps the tokens in cookies, so the browser gets only the user,
 * and signing out needs no token.
 */
export function sessionEndpoints(http: HttpClient) {
  return {
    register: (body: RegisterRequest): Promise<SessionResponse> =>
      http.request({ method: 'POST', path: '/auth/register', body }, sessionResponseSchema),
    login: (body: LoginRequest): Promise<SessionResponse> =>
      http.request({ method: 'POST', path: '/auth/login', body }, sessionResponseSchema),
    demo: (): Promise<SessionResponse> =>
      http.request({ method: 'POST', path: '/auth/demo' }, sessionResponseSchema),
    logout: (): Promise<void> => http.send({ method: 'POST', path: '/auth/logout' }),
    forgotPassword: (body: ForgotPasswordRequest): Promise<void> =>
      http.send({ method: 'POST', path: '/auth/password/forgot', body }),
    resetPassword: (body: ResetPasswordRequest): Promise<void> =>
      http.send({ method: 'POST', path: '/auth/password/reset', body }),
  };
}
