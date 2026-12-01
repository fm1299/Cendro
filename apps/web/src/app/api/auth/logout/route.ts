import type { NextRequest } from 'next/server';

import { handleSignOut } from '@/server/auth-routes';

export function POST(request: NextRequest) {
  return handleSignOut(request);
}
