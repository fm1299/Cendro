import { createTagSchema, type Tag, tagSchema, updateTagSchema } from '@expenses/shared';
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Res } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { createZodDto } from 'nestjs-zod';

import { type AuthenticatedUser, CurrentUser } from '../../common/context/current-user.decorator';
import { ResourceIdPipe } from '../../common/validation/resource-id.pipe';
import { TagsService } from './tags.service';

class TagDto extends createZodDto(tagSchema) {}
class CreateTagDto extends createZodDto(createTagSchema) {}
class UpdateTagDto extends createZodDto(updateTagSchema) {}

@ApiTags('tags')
@ApiBearerAuth()
@Controller('tags')
export class TagsController {
  constructor(private readonly tags: TagsService) {}

  @Get()
  @ApiOkResponse({ type: [TagDto] })
  list(@CurrentUser() user: AuthenticatedUser): Promise<Tag[]> {
    return this.tags.list(user.id);
  }

  @Post()
  @ApiCreatedResponse({ type: TagDto })
  @ApiOkResponse({ type: TagDto, description: 'The request had already succeeded' })
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: CreateTagDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Tag> {
    const { tag, created } = await this.tags.create(user.id, body);
    res.status(created ? 201 : 200);
    return tag;
  }

  @Patch(':id')
  @ApiOkResponse({ type: TagDto })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ResourceIdPipe) id: string,
    @Body() body: UpdateTagDto,
  ): Promise<Tag> {
    return this.tags.update(user.id, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiNoContentResponse()
  delete(@CurrentUser() user: AuthenticatedUser, @Param('id', ResourceIdPipe) id: string): Promise<void> {
    return this.tags.delete(user.id, id);
  }
}
