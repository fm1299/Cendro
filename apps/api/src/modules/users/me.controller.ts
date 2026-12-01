import { type Me, meSchema, updateMeSchema } from '@expenses/shared';
import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { createZodDto } from 'nestjs-zod';

import { type AuthenticatedUser, CurrentUser } from '../../common/context/current-user.decorator';
import { toMe } from './domain/user-account';
import { UsersService } from './users.service';

class MeDto extends createZodDto(meSchema) {}
class UpdateMeDto extends createZodDto(updateMeSchema) {}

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

  @Patch()
  @ApiOkResponse({ type: MeDto })
  async update(@CurrentUser() user: AuthenticatedUser, @Body() body: UpdateMeDto): Promise<Me> {
    return toMe(await this.users.update(user.id, body));
  }
}
