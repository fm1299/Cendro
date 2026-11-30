import type { UserRole } from '@expenses/shared';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';

import { Roles } from '../../common/context/roles.decorator';
import { RolesGuard } from './roles.guard';

class Controller {
  @Roles('admin')
  adminOnly() {
    return null;
  }

  anyone() {
    return null;
  }
}

function request(handler: 'adminOnly' | 'anyone', role: UserRole) {
  return {
    getHandler: () => Object.getOwnPropertyDescriptor(Controller.prototype, handler)?.value as unknown,
    getClass: () => Controller,
    switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }),
  } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  const guard = new RolesGuard(new Reflector());

  it('lets a listed role in, and anyone where none are listed', () => {
    expect(guard.canActivate(request('adminOnly', 'admin'))).toBe(true);
    expect(guard.canActivate(request('anyone', 'user'))).toBe(true);
  });

  it('answers other roles with FORBIDDEN', () => {
    expect(() => guard.canActivate(request('adminOnly', 'user'))).toThrow('FORBIDDEN');
  });
});
