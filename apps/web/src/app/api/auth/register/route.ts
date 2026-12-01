import type { NextRequest } from 'next/server';

import { handleSignIn } from '@/server/auth-routes';

export function POST(request: NextRequest) {
  return handleSignIn(request, '/auth/register');
}
