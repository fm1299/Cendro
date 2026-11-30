import { Module } from '@nestjs/common';

import { CategoriesModule } from '../categories';
import { FxModule } from '../fx';
import { TagsModule } from '../tags';
import { UsersModule } from '../users';
import { ExpensesController } from './expenses.controller';
import { ExpensesRepository } from './expenses.repository';
import { ExpensesService } from './expenses.service';

@Module({
  imports: [CategoriesModule, TagsModule, UsersModule, FxModule],
  controllers: [ExpensesController],
  providers: [ExpensesRepository, ExpensesService],
  exports: [ExpensesService],
})
export class ExpensesModule {}
