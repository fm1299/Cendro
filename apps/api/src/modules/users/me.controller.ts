import { type Me, meSchema } from '@expenses/shared';
import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { createZodDto } from 'nestjs-zod';

import { type AuthenticatedUser, CurrentUser } from '../../common/context/current-user.decorator';
import { toMe } from './domain/user-account';
import { UsersService } from './users.service';

class MeDto extends createZodDto(meSchema) {}

@ApiTags('account')
@ApiBearerAuth()
@Controller('me')
export class MeController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @ApiOkResponse({ type: MeDto })
  async get(@CurrentUser() user: AuthenticatedUser): Promise<Me> {
    return toMe(await this.users.getSignedIn(user.id));
  }
}
