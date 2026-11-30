import type { UserRole } from '@expenses/shared';
import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

import { AppError } from '../errors/app-error';

/** Who a request is from, as the access token says. */
export type AuthenticatedUser = {
  id: string;
  role: UserRole;
  isDemo: boolean;
};

declare module 'node:http' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- augmentation needs an interface
  interface IncomingMessage {
    /** Set by the authentication guard. */
    user?: AuthenticatedUser;
  }
}

export function currentUser(context: ExecutionContext): AuthenticatedUser {
  const { user } = context.switchToHttp().getRequest<Request>();
  if (!user) {
    // Only reachable by asking for the user on a `@Public()` route, which is a mistake in the code.
    throw new AppError('UNAUTHENTICATED');
  }
  return user;
}

/** The authenticated user. It is the only source of a `userId`. */
export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext) =>
  currentUser(context),
);
