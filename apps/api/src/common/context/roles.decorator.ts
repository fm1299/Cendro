import type { UserRole } from '@expenses/shared';
import { SetMetadata } from '@nestjs/common';

export const ROLES = 'auth:roles';

/** Limits a route to users with one of these roles. */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES, roles);
