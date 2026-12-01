import { Readable } from 'node:stream';

import {
  createExpenseSchema,
  type Expense,
  expenseFilterSchema,
  expenseListQuerySchema,
  expenseSchema,
  type Page,
  pageSchema,
  updateExpenseSchema,
} from '@expenses/shared';
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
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
class ExpenseExportQueryDto extends createZodDto(expenseFilterSchema) {}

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

  /** Declared before `:id`, which would otherwise take `export.csv` for an id. */
  @Get('export.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="expenses.csv"')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ description: 'The expenses the filters match, as CSV', content: { 'text/csv': {} } })
  exportCsv(@CurrentUser() user: AuthenticatedUser, @Query() query: ExpenseExportQueryDto): StreamableFile {
    return new StreamableFile(Readable.from(this.expenses.exportCsv(user.id, query)));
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
