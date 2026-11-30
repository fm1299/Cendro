import type { UserRole } from '@expenses/shared';
import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { currentUser } from '../../common/context/current-user.decorator';
import { ROLES } from '../../common/context/roles.decorator';
import { AppError } from '../../common/errors/app-error';

/** Enforces `@Roles()`. It runs after authentication. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    const roles = this.reflector.getAllAndOverride<UserRole[] | undefined>(ROLES, targets);
    if (roles && !roles.includes(currentUser(context).role)) {
      throw new AppError('FORBIDDEN');
    }
    return true;
  }
}
