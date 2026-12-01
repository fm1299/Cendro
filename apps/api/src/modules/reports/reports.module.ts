import { Module } from '@nestjs/common';

import { CategoriesModule } from '../categories';
import { ExpensesModule } from '../expenses';
import { TagsModule } from '../tags';
import { UsersModule } from '../users';
import { DataExportController } from './data-export.controller';
import { DataExportService } from './data-export.service';
import { ReportsController } from './reports.controller';
import { ReportsRepository } from './reports.repository';
import { ReportsService } from './reports.service';

@Module({
  imports: [UsersModule, CategoriesModule, TagsModule, ExpensesModule],
  controllers: [ReportsController, DataExportController],
  providers: [ReportsRepository, ReportsService, DataExportService],
})
export class ReportsModule {}
