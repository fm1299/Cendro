import { type ReportSummary, reportSummaryQuerySchema, reportSummarySchema } from '@expenses/shared';
import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { createZodDto } from 'nestjs-zod';

import { type AuthenticatedUser, CurrentUser } from '../../common/context/current-user.decorator';
import { ReportsService } from './reports.service';

class ReportSummaryDto extends createZodDto(reportSummarySchema) {}
class ReportSummaryQueryDto extends createZodDto(reportSummaryQuerySchema) {}

@ApiTags('reports')
@ApiBearerAuth()
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('summary')
  @ApiOkResponse({ type: ReportSummaryDto })
  summary(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ReportSummaryQueryDto,
  ): Promise<ReportSummary> {
    return this.reports.summary(user.id, query.month);
  }
}
