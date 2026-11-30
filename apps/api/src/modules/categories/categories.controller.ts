import {
  type Category,
  categoryListQuerySchema,
  categorySchema,
  createCategorySchema,
  updateCategorySchema,
} from '@expenses/shared';
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { createZodDto } from 'nestjs-zod';

import { type AuthenticatedUser, CurrentUser } from '../../common/context/current-user.decorator';
import { ResourceIdPipe } from '../../common/validation/resource-id.pipe';
import { CategoriesService } from './categories.service';

class CategoryDto extends createZodDto(categorySchema) {}
class CreateCategoryDto extends createZodDto(createCategorySchema) {}
class UpdateCategoryDto extends createZodDto(updateCategorySchema) {}
class CategoryListQueryDto extends createZodDto(categoryListQuerySchema) {}

@ApiTags('categories')
@ApiBearerAuth()
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  @ApiOkResponse({ type: [CategoryDto] })
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: CategoryListQueryDto): Promise<Category[]> {
    return this.categories.list(user.id, query);
  }

  @Post()
  @ApiCreatedResponse({ type: CategoryDto })
  @ApiOkResponse({ type: CategoryDto, description: 'The request had already succeeded' })
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: CreateCategoryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Category> {
    const { category, created } = await this.categories.create(user.id, body);
    res.status(created ? 201 : 200);
    return category;
  }

  @Patch(':id')
  @ApiOkResponse({ type: CategoryDto })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ResourceIdPipe) id: string,
    @Body() body: UpdateCategoryDto,
  ): Promise<Category> {
    return this.categories.update(user.id, id, body);
  }

  @Post(':id/archive')
  @HttpCode(200)
  @ApiOkResponse({ type: CategoryDto })
  archive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ResourceIdPipe) id: string,
  ): Promise<Category> {
    return this.categories.setArchived(user.id, id, true);
  }

  @Post(':id/unarchive')
  @HttpCode(200)
  @ApiOkResponse({ type: CategoryDto })
  unarchive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ResourceIdPipe) id: string,
  ): Promise<Category> {
    return this.categories.setArchived(user.id, id, false);
  }
}
