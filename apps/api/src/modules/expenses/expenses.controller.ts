import {
  createExpenseSchema,
  type Expense,
  expenseListQuerySchema,
  expenseSchema,
  type Page,
  pageSchema,
  updateExpenseSchema,
} from '@expenses/shared';
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Res } from '@nestjs/common';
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
import { ExpensesService } from './expenses.service';

class ExpenseDto extends createZodDto(expenseSchema) {}
class ExpensePageDto extends createZodDto(pageSchema(expenseSchema)) {}
class CreateExpenseDto extends createZodDto(createExpenseSchema) {}
class UpdateExpenseDto extends createZodDto(updateExpenseSchema) {}
class ExpenseListQueryDto extends createZodDto(expenseListQuerySchema) {}

@ApiTags('expenses')
@ApiBearerAuth()
@Controller('expenses')
export class ExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  @Get()
  @ApiOkResponse({ type: ExpensePageDto })
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: ExpenseListQueryDto): Promise<Page<Expense>> {
    return this.expenses.list(user.id, query);
  }

  @Post()
  @ApiCreatedResponse({ type: ExpenseDto })
  @ApiOkResponse({ type: ExpenseDto, description: 'The request had already succeeded' })
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: CreateExpenseDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Expense> {
    const { expense, created } = await this.expenses.create(user.id, body);
    res.status(created ? 201 : 200);
    return expense;
  }

  @Get(':id')
  @ApiOkResponse({ type: ExpenseDto })
  get(@CurrentUser() user: AuthenticatedUser, @Param('id', ResourceIdPipe) id: string): Promise<Expense> {
    return this.expenses.get(user.id, id);
  }

  @Patch(':id')
  @ApiOkResponse({ type: ExpenseDto })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ResourceIdPipe) id: string,
    @Body() body: UpdateExpenseDto,
  ): Promise<Expense> {
    return this.expenses.update(user.id, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiNoContentResponse()
  delete(@CurrentUser() user: AuthenticatedUser, @Param('id', ResourceIdPipe) id: string): Promise<void> {
    return this.expenses.delete(user.id, id);
  }
}
