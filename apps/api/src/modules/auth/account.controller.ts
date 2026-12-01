import { deleteAccountSchema } from '@expenses/shared';
import { Body, Controller, Delete, HttpCode } from '@nestjs/common';
import { ApiBearerAuth, ApiNoContentResponse, ApiTags } from '@nestjs/swagger';
import { createZodDto } from 'nestjs-zod';

import { type AuthenticatedUser, CurrentUser } from '../../common/context/current-user.decorator';
import { AuthRateLimit } from '../../common/throttling/rate-limit.decorator';
import { AuthService } from './auth.service';

class DeleteAccountDto extends createZodDto(deleteAccountSchema) {}

/**
 * The part of `/me` that needs the password, which this module checks. The rest of it is in the users module,
 * which can't depend on this one.
 */
@ApiTags('account')
@ApiBearerAuth()
@Controller('me')
export class AccountController {
  constructor(private readonly auth: AuthService) {}

  /** Limited like signing in, since it asks for the password too. */
  @AuthRateLimit()
  @Delete()
  @HttpCode(204)
  @ApiNoContentResponse()
  delete(@CurrentUser() user: AuthenticatedUser, @Body() body: DeleteAccountDto): Promise<void> {
    return this.auth.deleteAccount(user.id, body.password);
  }
}
