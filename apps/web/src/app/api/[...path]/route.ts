import type { NextRequest } from 'next/server';

import { proxyToApi } from '@/server/api-proxy';

type Context = { params: Promise<{ path: string[] }> };

/** Every call the browser makes to the API goes through here (ARCHITECTURE §6). */
async function handler(request: NextRequest, { params }: Context) {
  return proxyToApi(request, (await params).path);
}

export { handler as DELETE, handler as GET, handler as PATCH, handler as POST, handler as PUT };
