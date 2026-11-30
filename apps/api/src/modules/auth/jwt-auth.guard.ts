import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';

import { IS_PUBLIC } from '../../common/context/public.decorator';
import { AppError } from '../../common/errors/app-error';
import { TokenService } from './token.service';

const BEARER = /^Bearer +([^ ]+)$/i;

/** Applied to every route: without `@Public()`, it needs a valid access token. */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC, targets)) {
      return true;
    }

    const req = context.switchToHttp().getRequest<Request>();
    const token = BEARER.exec(req.headers.authorization ?? '')?.[1];
    if (!token) {
      throw new AppError('UNAUTHENTICATED');
    }
    req.user = await this.tokens.verifyAccessToken(token);
    if (req.context) {
      req.context.userId = req.user.id;
    }
    return true;
  }
}
