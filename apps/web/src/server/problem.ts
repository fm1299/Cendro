import 'server-only';

import { ERROR_STATUS_BY_CODE, type ErrorCode } from '@expenses/shared';
import { NextResponse } from 'next/server';
import { v7 as uuidv7 } from 'uuid';

/** What a client may send as a request id, which the API accepts too (ARCHITECTURE §5.1). */
const REQUEST_ID = /^[A-Za-z0-9._:-]{1,128}$/;

export function requestIdOf(request: { headers: { get: (name: string) => string | null } }): string {
  const sent = request.headers.get('x-request-id');
  return sent && REQUEST_ID.test(sent) ? sent : uuidv7();
}

/** An error the web app's server raises itself, in the same RFC 9457 shape the API uses. */
export function problemResponse(code: ErrorCode, requestId: string): NextResponse {
  const status = ERROR_STATUS_BY_CODE[code];
  const title = code.charAt(0) + code.slice(1).toLowerCase().replaceAll('_', ' ');
  return NextResponse.json(
    { type: 'about:blank', title, status, code, requestId },
    { status, headers: { 'content-type': 'application/problem+json', 'x-request-id': requestId } },
  );
}
